// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared scripts, in a copy of the Claude Code plugin (which node build/copies.js makes from shared/plugin/), and a
 * conversation whose agent goes on in Agent Tower's conversation host with no window showing it
 * (shared/plugin/claude/agent_states.js hosted(), in_host(), open_now()): the host's state file names it, so its
 * supervisor's peek says what it does rather than that it is idle or closed, a lead in that state counts as open for
 * the note a managed conversation gets (steward.js lead_open()), and a hand-off goes to it (steward-relay.js
 * handoff_check()). For each of the three agents; once the host's process is gone, none of it holds.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

const CC = 'c1a0d000-1111-4222-8333-4444bbbb0001';
const CX = '01a20000-0000-7000-8000-0000bbbb0002';
const OC = 'ses_0000bbbb0003AliveQ';

module.exports = async ({ eq, tmp, root }) => {
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const plugin = tmp('host-alive-plugin');
  fs.cpSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan'), plugin, { recursive: true });
  const hooks = path.join(plugin, 'hooks');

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
    return { env: { ...process.env, AGENT_TOWER_HOST_HOME: hostHome, AGENT_WORK_PLAN_HOME: home, CLAUDE_CONFIG_DIR: config },
      sup: path.join(home, 'supervisors') };
  };
  const py = (m, body) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const path = require('path');
const m = (name) => require(path.join(${JSON.stringify(hooks)}, name + '.js'));
${body}`], { encoding: 'utf8', env: m.env, timeout: 120000 });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };
  const KEYS = [CC, `codex:${CX}`, `opencode:${OC}`, `opencode-plus:${OC}`];
  /* steward-relay.js calls stewards_of and lead_of through the steward_table module, so the body can put its own on it. */
  const BODY = `
const agent_states = m('agent_states'), steward = m('steward'), steward_table = m('steward_table'), source_ids = m('source_ids');
const relay = m('steward-relay');
const keys = ${JSON.stringify(KEYS)};
const found = agent_states.read();
const out = { inHost: keys.map((k) => agent_states.in_host(k)), open: keys.map((k) => agent_states.open_now(k)),
  words: keys.slice(1, 3).map((k) => agent_states.words(found[source_ids.canonical_key(k)])),
  leadOpen: keys.slice(0, 3).map((k) => steward.lead_open(${JSON.stringify('SUP')}, k)) };
const checks = [];
for (const lead of keys.slice(0, 3)) {
  steward_table.stewards_of = () => ['someone'];
  steward_table.lead_of = () => lead;
  checks.push(relay.handoff_check(${JSON.stringify('SUP')}, 'codex:Managed01', {})[0]);
}
out.handoff = checks;
process.stdout.write(JSON.stringify(out));`;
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
