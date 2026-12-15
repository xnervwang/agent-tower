// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared Python and a conversation whose agent goes on in Agent Tower's conversation host with no window showing
 * it (shared/plugin/claude/agent_states.py hosted(), in_host(), open_now()): the host's state file names it, so its
 * supervisor's peek says what it does rather than that it is idle or closed, a lead in that state counts as open for
 * the note a managed conversation gets (steward.py lead_open()), and a hand-off goes to it (steward-relay.py
 * handoff_check()). For each of the three agents; once the host's process is gone, none of it holds.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

const CC = 'c1a0d000-1111-4222-8333-4444bbbb0001';
const CX = '01a20000-0000-7000-8000-0000bbbb0002';
const OC = 'ses_0000bbbb0003AliveQ';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here, so the shared Python is not checked'); return; }
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('host-alive-py'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  fs.copyFileSync(path.join(shared, 'claude', 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));

  /* A machine whose conversation host, run by process `pid`, has the three conversations open with no window on them. */
  const machine = (name, pid) => {
    const base = tmp(`host-alive-${name}`);
    const hostHome = path.join(base, 'agent-tower'), home = path.join(base, 'agent-work-plan'), config = path.join(base, 'claude');
    for (const d of [home, config, path.join(home, 'supervisors', 'windows')]) fs.mkdirSync(d, { recursive: true });
    const inst = path.join(dirs(hostHome).instances, 'live');
    fs.mkdirSync(inst, { recursive: true });
    const row = (engine, id, state, extra = {}) => ({ [`${engine}:${id}`]: { engine, id, state, title: id, cwd: '/w', attached: 0, lastActiveAt: 1, ...extra } });
    fs.writeFileSync(path.join(inst, 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid, startedAt: 1, at: 1,
      conversations: { ...row('claude', CC, 'working'), ...row('codex', CX, 'waiting', { waitingFor: { kind: 'permission', tool: 'Bash' } }), ...row('opencode', OC, 'background') } }));
    return { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', AGENT_TOWER_HOST_HOME: hostHome, AGENT_WORK_PLAN_HOME: home, CLAUDE_CONFIG_DIR: config },
      sup: path.join(home, 'supervisors') };
  };
  const py = (m, body) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, sys, importlib.util\nsys.path.insert(0, ${JSON.stringify(hooks)})\n${body}`],
      { encoding: 'utf8', env: m.env, timeout: 120000 });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };
  const KEYS = [CC, `codex:${CX}`, `opencode:${OC}`, `opencode-plus:${OC}`];
  const BODY = `
import agent_states, steward, steward_table, source_ids
keys = json.loads(sys.argv[1]) if len(sys.argv) > 1 else ${JSON.stringify(KEYS)}
spec = importlib.util.spec_from_file_location("relay", ${JSON.stringify(path.join(hooks, 'steward-relay.py'))})
relay = importlib.util.module_from_spec(spec); spec.loader.exec_module(relay)
found = agent_states.read()
out = {"inHost": [agent_states.in_host(k) for k in keys], "open": [agent_states.open_now(k) for k in keys],
       "words": [agent_states.words(found.get(source_ids.canonical_key(k))) for k in keys[1:3]],
       "leadOpen": [steward.lead_open(${JSON.stringify('SUP')}, k) for k in keys[:3]]}
checks = []
for lead in keys[:3]:
    relay.steward_table.stewards_of = lambda t, m: ["someone"]
    relay.steward_table.lead_of = lambda t, m, lead=lead: lead
    checks.append(relay.handoff_check(${JSON.stringify('SUP')}, "codex:Managed01", {})[0])
out["handoff"] = checks
print(json.dumps(out))`;
  const run = (m) => py(m, BODY.replace(/"SUP"/g, JSON.stringify(m.sup)));

  {
    const got = run(machine('live', process.pid));
    eq([got.inHost, got.open], [[true, true, true, true], [true, true, true, true]],
      'Claude Code, Codex and OpenCode: a conversation the host has open is in the host and open, with no window showing it, OpenCode\'s under either of its ids');
    eq(got.words, ['waiting for the user to approve Bash in its window', 'running background work'],
      "a supervisor's peek at one that no window lists says what the host says it does");
    eq(got.leadOpen, [true, true, true], 'a lead of each agent whose agent goes on in the host counts as open for the note a managed conversation gets');
    eq(got.handoff, ['', '', ''], 'and a hand-off goes to it');
  }
  {
    const got = run(machine('gone', fakePid(3)));
    eq([got.inHost, got.leadOpen, got.words], [[false, false, false, false], [false, false, false], ['idle, or not open in any window', 'idle, or not open in any window']],
      "once the host's process is gone, none of them is open");
    eq((got.handoff || []).map((x) => x.startsWith('Not done: its lead supervisor is not open in a VS Code window.')), [true, true, true],
      'and a hand-off to such a lead is refused as before');
  }
};
