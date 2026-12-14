// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the shared Python finds the supervisors' table (shared/plugin/hooks/claude_data.py supervisors()): the folder
 * AGENT_TOWER_SUPERVISORS names in a test, else Agent Tower's supervisors folder once the machine's switch record has the
 * supervisors past "migrating", else Claude Code Plus's plugin data folder; and Claude Code's plans (claude_plans()).
 * The switch record's reader, switch_record.py, is a stand-in here that gives the state in the environment. With Agent
 * Tower keeping the table, a supervisor's request goes to its relay folder, steward-relay.py stamps its own requests with
 * the call they came from, and the supervisor's list and supervise_peek read a Claude Code conversation's plan from the
 * path the table recorded. The chat's src/host/claude-data.js follows the same rule.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const SUP = S(1), M = S(4);
const CX = 'codex:Thread01';

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  const shared = path.join(root, 'shared', 'plugin');
  const hooksOf = {};
  for (const agent of ['claude', 'codex']) {
    const dir = path.join(tmp(`folder-${agent}`), 'hooks');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(dir, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(dir, f));
    fs.copyFileSync(path.join(shared, agent, 'plan_agent.py'), path.join(dir, 'plan_agent.py'));
    fs.writeFileSync(path.join(dir, 'switch_record.py'), 'import os\n\n\ndef read(part):\n'
      + '    return os.environ.get("TEST_SWITCH_" + part.upper(), "legacy")\n\n\ndef is_legacy(part):\n    return read(part) == "legacy"\n');
    hooksOf[agent] = dir;
  }
  /* A machine of its own for each case: Claude Code's configuration folder, Agent Tower's shared folder and, as `state`,
     the supervisors' state in the switch record; `claude` the state of its claude part, and with 'agent-tower' Agent
     Tower's plugin data folder is there, as Claude Code makes it once the plugin is registered. */
  const machine = (name, { state = 'legacy', claude = 'legacy', named = '' } = {}) => {
    const base = tmp(`folder-${name}`);
    const config = path.join(base, 'claude'), home = path.join(base, 'agent-work-plan');
    const sup = path.join(home, 'supervisors');
    fs.mkdirSync(config, { recursive: true });
    fs.mkdirSync(sup, { recursive: true });
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home,
      TEST_SWITCH_SUPERVISORS: state, TEST_SWITCH_CLAUDE: claude };
    if (claude === 'agent-tower') fs.mkdirSync(path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower'), { recursive: true });
    delete env.AGENT_TOWER_SUPERVISORS;
    if (named) env.AGENT_TOWER_SUPERVISORS = named;
    return { base, config, home, sup, env, cc: path.join(config, 'plugins', 'data', 'agent-work-plan-claude-code-extras'),
      ap: path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower') };
  };
  const py = (m, agent, body, args = []) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(hooksOf[agent])})\n${body}`, ...args],
      { encoding: 'utf8', env: m.env, timeout: 120000 });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };

  /* ── The chat's reader ── */
  {
    const claudeData = require(path.join(root, 'chat', 'src', 'host', 'claude-data.js'));
    const free = machine('js-free'), named = machine('js-named', { named: '/x/given' });
    const record = (state) => ({ isLegacy: (part) => (part === 'supervisors' ? state : 'legacy') === 'legacy' });
    eq([claudeData.supervisors(free.env, record('legacy')), claudeData.supervisors(free.env, record('migrating')),
      claudeData.supervisors(free.env, record('agent-tower')), claudeData.supervisors(named.env, record('legacy'))],
    [free.cc, free.sup, free.sup, '/x/given'],
    'the chat finds the table in Claude Code Plus\'s folder while the supervisors are legacy, then in Agent Tower\'s, and in the folder AGENT_TOWER_SUPERVISORS names first');
    eq(claudeData.supervisors(Object.assign({}, free.env, { AGENT_TOWER_SUPERVISORS: 'relative/dir' }), record('legacy')), free.cc,
      'a relative AGENT_TOWER_SUPERVISORS is not taken');
  }

  if (!python) { note('no Python 3.7 or later here: where the shared Python finds the supervisors was not checked'); return; }

  /* ── The rule ── */
  {
    const body = `
import claude_data as D
print(json.dumps([D.supervisors(), D.supervisors(sys.argv[1]), D.claude_plans(), D.claude_plans(sys.argv[1]), D.kept_by_agent_tower()]))`;
    const given = '/given/plugin/data';
    const free = machine('rule-free'), moving = machine('rule-moving', { state: 'migrating' }), owned = machine('rule-owned', { state: 'agent-tower', claude: 'agent-tower' });
    const later = machine('rule-later', { state: 'retired' }), named = machine('rule-named', { named: '/x/named' });
    /* supervisors() gives the folder given as os.path.normpath writes it, with back slashes on Windows. */
    eq(py(free, 'claude', body, [given]), [free.cc, path.normalize(given), free.cc, given, ''],
      'while the supervisors are legacy, the table and Claude Code\'s plans are in Claude Code Plus\'s folder, or the folder given');
    eq(py(moving, 'claude', body, [given])[0], moving.sup, 'once they are migrating, the table is in Agent Tower\'s folder');
    eq(py(owned, 'claude', body, [given]), [owned.sup, owned.sup, owned.ap, given, owned.sup],
      'once the switch record has them at agent-tower the table is in Agent Tower\'s supervisors folder, whatever folder is given, and with the claude part at agent-tower Claude Code\'s plans are in Agent Tower\'s plugin folder');
    eq(py(later, 'claude', body, [given])[0], later.sup, 'and so with a state this build does not know');
    eq(py(named, 'claude', body, [given]), ['/x/named', '/x/named', named.cc, given, '/x/named'],
      'AGENT_TOWER_SUPERVISORS, set in a test, names the folder of the table outright, and leaves Claude Code\'s plans where the claude part has them');
    eq(py(free, 'claude', body, [path.join(free.config, 'plugins', 'data', 'agent-work-plan-agent-tower')])[1], free.cc,
      'given Agent Tower\'s own plugin folder before Agent Tower keeps the table, the table is in Claude Code Plus\'s folder beside it');
  }

  /* ── A supervisor's request with Agent Tower keeping the table ── */
  {
    const m = machine('request', { state: 'agent-tower' });
    const plan = path.join(m.ap, M + '.json');
    fs.mkdirSync(m.ap, { recursive: true });
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Fix the parser', state: 'doing' }] }));
    fs.writeFileSync(path.join(m.sup, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [CX]: { manages: [M], at: 1, title: 'Codex supervisor', names: { [M]: 'Fix the build' }, paths: { [M]: plan } } },
      leads: { [M]: { lead: CX, term: 2, at: 1, why: 'first' } } }));
    const got = py(m, 'codex', `
import os, supervising as S
got = S.request_relay(${JSON.stringify(CX)}, ${JSON.stringify(M)}, "Run the tests.", wait=0.4)
left = sorted(os.listdir(os.path.join(sys.argv[1], "relay")))
print(json.dumps([got["outcome"], got["reason"], left]))`, [m.sup]);
    eq([got[0], /Agent Tower carries out a supervisor's requests in the window that shows it/.test(got[1]), got[2]], ['untaken', true, []],
      'a request goes to the relay folder beside Agent Tower\'s table, and no window taking it says that the window showing the supervisor would');
    const list = py(m, 'codex', `
import io, contextlib, runpy
out = io.StringIO()
sys.argv = ["steward.py", "--key", ${JSON.stringify(CX)}, "--list", sys.argv[1]]
with contextlib.redirect_stdout(out):
    try:
        runpy.run_path(${JSON.stringify(path.join(hooksOf.codex, 'steward.py'))}, run_name="__main__")
    except SystemExit:
        pass
print(json.dumps(out.getvalue()))`, [tmp('request-codex-plans')]);
    eq(/doing: Fix the parser/.test(String(list)), true,
      'the supervisor\'s list reads a Claude Code conversation\'s plan from the path Agent Tower recorded in the table');
    const peek = py(m, 'codex', `
import peeking
print(json.dumps(peeking.peek(${JSON.stringify(CX)}, ${JSON.stringify(M)})))`);
    eq(/Fix the parser/.test(String(peek)), true, 'supervise_peek reads it from the same path');
  }

  /* ── steward-relay.py's own requests carry the call ── */
  {
    const m = machine('relay', { state: 'agent-tower' });
    fs.writeFileSync(path.join(m.sup, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [SUP]: { manages: [M], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build' } } },
      leads: { [M]: { lead: SUP, term: 3, at: 1, why: 'first' } } }));
    const relay = path.join(m.sup, 'relay');
    const child = cp.spawn(python, ['-B', path.join(hooksOf.claude, 'steward-relay.py'), '--close', M],
      { env: Object.assign({}, m.env, { CLAUDE_CODE_SESSION_ID: SUP }), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    const ended = new Promise((r) => child.on('close', r));
    let seen = null;
    for (let i = 0; i < 200 && !seen; i++) {
      await wait(50);
      const name = (fs.existsSync(relay) ? fs.readdirSync(relay) : []).find((n) => n.endsWith('.v4.json'));
      if (!name) continue;
      const id = name.slice(0, -'.v4.json'.length);
      const taken = path.join(relay, `${id}.taken-1`);
      fs.renameSync(path.join(relay, name), taken);
      seen = JSON.parse(fs.readFileSync(taken, 'utf8'));
      fs.writeFileSync(path.join(relay, `${id}.result.json`), JSON.stringify({ outcome: 'submitted', reason: '' }));
      fs.unlinkSync(taken);
    }
    await ended;
    eq(seen && [seen.action, seen.to, seen.source, seen.term, seen.caller, seen.via, seen.call],
      ['close', M, 'claude-code', 3, SUP, 'command', { tool: 'steward-relay.py', text: '', to: M, confirmed: false }],
      'with Agent Tower keeping the table, steward-relay.py --close writes its request beside it, with the source, the caller, via and the call');
    eq(/^Closed:/m.test(out), true, 'and prints the window\'s answer');
  }
};
