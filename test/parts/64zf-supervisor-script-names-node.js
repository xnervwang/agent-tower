// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plugin's scripts run in their Node form only, so the host and the build tools name them so: the supervisors'
 * relay takes steward-relay.js as the script's name and still takes the Python script's for the requests an older copy
 * of the plugin wrote (src/supervisors/relay.js SCRIPT, SCRIPT_TOOLS; chat/src/host/supervise.js KINDS), and the
 * injection statistics count a row written with plan-row.js as one written with plan-row.py
 * (build/plan-injection-stats.js planCall()).
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const relay = require(path.join(root, 'src', 'supervisors', 'relay.js'));
  const { KINDS } = require(path.join(root, 'chat', 'src', 'host', 'supervise.js'));
  /* A handoff only the script makes; the other kinds it makes, the supervise_* tool of the same name makes for the
     other agents' supervisors. */
  const scripted = ['close', 'open', 'resume', 'handoff', 'draft', 'archive', 'transfer'];
  eq([relay.SCRIPT, [...relay.SCRIPT_TOOLS].sort(), scripted.map((k) => KINDS[k] && KINDS[k].tool)],
    ['steward-relay.js', ['steward-relay.js', 'steward-relay.py'], scripted.map((k) => (k === 'handoff' ? 'steward-relay.js' : `supervise_${k}`))],
    'the relay names its script steward-relay.js, and still takes the requests the Python script of an older copy wrote');

  const stats = require(path.join(root, 'build', 'plan-injection-stats.js'));
  const plan = '/home/u/.claude/plugins/data/agent-work-plan-agent-tower/c1a0d000-2222-4333-8444-5555666677aa.json';
  const node = `'/home/u/.agent-tower/bin/run-node' '/home/u/.claude/plugins/x/hooks/plan-row.js' '${plan}'`;
  const python = `python3 '/home/u/.claude/plugins/x/hooks/plan-row.py' '${plan}'`;
  eq([stats.planCall('Bash', { command: `${node} set 3 done` }), stats.planCall('Bash', { command: `${node} status --doing x` }),
    stats.planCall('Bash', { command: `${python} set 3 done` }), stats.planCall('Bash', { command: `'/x/run-node' '/x/plan-row.js' /tmp/other.json set 3 done` })],
  ['row', 'plan', 'row', ''], 'the injection statistics count plan-row.js setting a row of the plan as a row written, as they count plan-row.py');
};
