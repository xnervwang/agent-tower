// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fields Agent Tower's relay asks a supervisor's agent to confirm (src/supervisors/relay.js SCRIPT_FIELDS, the kinds
 * steward-relay.js and the supervise_* tools of the same name make) against the checks that confirm them
 * (chat/src/host/supervise.js), for every such kind with every field it can carry, and for the supervisor of each
 * agent: a Claude Code one with its Bash tool and an Antigravity one with run_command, each running steward-relay.js
 * (read back by chat/src/host/shell-calls.js), and an OpenCode and a Codex one with the tool. Each request is built from
 * the relay's own fields, as the relay passes them on (the call without its tool and text, then at and via), and each
 * call as the agent would make it; no check is stood in for. Each has to be confirmed.
 */
const path = require('path');

const SUP = '5c000000-0000-4000-8000-0000000000a1';
const OTHER = '5c000000-0000-4000-8000-0000000000a2';
const TO = '5c000000-0000-4000-8000-0000000000b2';
const CX = 'codex:0199c000-1111-7222-8333-444455556666';
const SCRIPT = '/plugins/agent-work-plan/hooks/steward-relay.js';

module.exports = async ({ eq, root }) => {
  const relay = require(path.join(root, 'src', 'supervisors', 'relay.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const { createSuperviseChecks } = require(path.join(root, 'chat', 'src', 'host', 'supervise.js'));

  /* Each kind with every field it can carry, and some with fewer: the request's fields as the relay reads them, its
     text, and the same request as steward-relay.js's arguments. */
  const CASES = [
    ['close', { to: TO, confirmed: true }, '', ['--close', TO, '--confirmed']],
    ['close', { to: TO }, '', ['--close', TO]],
    ['open', { to: '/w/repo', temp: true, agent: 'claude', model: 'opus', effort: 'high', worktree: 'export-csv', base: 'main', tab: true }, 'Start.',
      ['--open', '/w/repo', '--temp', '--agent', 'claude', '--model', 'opus', '--effort', 'high', '--worktree', 'export-csv', '--base', 'main', '--tab']],
    ['open', { to: '/w/repo', worktree: 'export-csv', show: true }, 'Start.', ['--open', '/w/repo', '--worktree', 'export-csv', '--show']],
    ['open', { to: '/w/repo' }, 'Start.', ['--open', '/w/repo']],
    ['resume', { to: TO, show: true }, 'Go on.', ['--resume', TO, '--show']],
    ['resume', { to: TO, tab: true }, '', ['--resume', TO, '--tab']],
    ['handoff', {}, 'This belongs elsewhere.', ['--handoff']],
    ['draft', { to: TO, row: '2.1' }, 'Yes, go on.', ['--draft', TO, '2.1']],
    ['archive', { ids: [TO, CX] }, '', ['--archive', TO, CX]],
    ['transfer', { to: OTHER, ids: [TO, CX] }, '', ['--transfer', OTHER, TO, CX]],
    ['transfer', { to: OTHER, ids: [TO], auto: true }, 'It has no work left here.', ['--transfer', OTHER, TO, '--auto']],
  ];
  eq([...new Set(CASES.map((c) => c[0]))].sort(), Object.keys(relay.SCRIPT_FIELDS).sort(), 'every kind the relay asks fields of has a case');

  /* The supervisors, by the agent each runs in: how its conversation reports the call, and how the request says it was
     made. */
  const command = (args, text) => `node ${SCRIPT} ${args.join(' ')} <<'EOF'\n${text}\nEOF`;
  const AGENTS = [
    { engine: 'claude', via: 'command', call: (kind, fields, text, args) => ['Bash', { command: command(args, text) }] },
    { engine: 'antigravity', via: 'command', call: (kind, fields, text, args) => ['run_command', { CommandLine: command(args, text) }] },
    { engine: 'opencode', via: 'tool', call: (kind, fields, text) => [relay.TOOL_OF[kind], Object.assign({}, fields, text ? { text } : {})] },
    { engine: 'codex', via: 'tool', call: (kind, fields, text) => [`work_plan_${relay.TOOL_OF[kind]}`, Object.assign({}, fields, text ? { text } : {})] },
  ];

  const got = [], want = [];
  for (const agent of AGENTS) {
    for (const [action, given, text, args] of CASES) {
      const kind = relay.KIND_OF[action];
      /* Only the script makes a handoff. */
      if (agent.via === 'tool' && !relay.TOOL_OF[kind]) continue;
      const req = Object.assign({ action, text }, given);
      /* The conversation the request names, as the relay reads it: an open names a folder. */
      const to = action === 'open' ? String(req.to || '') : keys.managedId(req.to) || String(req.to || '');
      const fields = relay.SCRIPT_FIELDS[action](req, to);
      let clock = 10 * 60 * 1000;
      const logged = [];
      const checks = createSuperviseChecks({ now: () => clock, confirmMs: 0, pollMs: 5, isOpen: () => true, engineOf: () => agent.engine, platform: 'linux',
        log: (l) => logged.push(l) });
      const listeners = new Set();
      checks.track(SUP, { on(fn) { listeners.add(fn); return () => listeners.delete(fn); } });
      const [name, input] = agent.call(kind, fields, text, args);
      for (const fn of [...listeners]) fn({ type: 'toolCall', id: 'c1', name, input });
      clock += 500;
      const ok = await checks.madeRequest(SUP, kind, text, Object.assign({}, fields, { at: clock, via: agent.via }));
      checks.dispose();
      const label = `${agent.engine} ${args.join(' ')}`;
      got.push([label, ok, ok ? '' : logged.join(' | ')]);
      want.push([label, true, '']);
    }
  }
  eq(got, want, 'each kind, with each field it can carry, is confirmed from the call of a supervisor of each agent');
};
