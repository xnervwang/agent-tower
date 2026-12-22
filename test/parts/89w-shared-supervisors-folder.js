// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the shared Python finds the supervisors' table (shared/plugin/hooks/claude_data.py supervisors()): the folder
 * AGENT_TOWER_SUPERVISORS names in a test, else Agent Tower's supervisors folder; and Claude Code's plans
 * (claude_plans()). A supervisor's request goes to the relay folder beside the table, steward-relay.py stamps its own
 * requests with the call they came from, and the supervisor's list and supervise_peek read a Claude Code conversation's
 * plan from the path the table recorded. The chat's src/host/claude-data.js follows the same rule.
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
    hooksOf[agent] = dir;
  }
  /* A machine of its own for each case: Claude Code's configuration folder with Agent Tower's plugin data folder in it, as
     Claude Code makes it once the plugin is registered, and Agent Tower's shared folder. */
  const machine = (name, { named = '' } = {}) => {
    const base = tmp(`folder-${name}`);
    const config = path.join(base, 'claude'), home = path.join(base, 'agent-work-plan');
    const sup = path.join(home, 'supervisors');
    fs.mkdirSync(config, { recursive: true });
    fs.mkdirSync(sup, { recursive: true });
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home };
    fs.mkdirSync(path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower'), { recursive: true });
    delete env.AGENT_TOWER_SUPERVISORS;
    if (named) env.AGENT_TOWER_SUPERVISORS = named;
    return { base, config, home, sup, env, ap: path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower') };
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
    eq([claudeData.supervisors(free.env), claudeData.supervisors(named.env)], [free.sup, '/x/given'],
      'the chat finds the table in Agent Tower\'s supervisors folder, and in the folder AGENT_TOWER_SUPERVISORS names first');
    eq(claudeData.supervisors(Object.assign({}, free.env, { AGENT_TOWER_SUPERVISORS: 'relative/dir' })), free.sup,
      'a relative AGENT_TOWER_SUPERVISORS is not taken');
  }

  if (!python) { note('no Python 3.7 or later here: where the shared Python finds the supervisors was not checked'); return; }

  /* ── The rule ── */
  {
    const body = `
import claude_data as D
print(json.dumps([D.supervisors(), D.supervisors(sys.argv[1]), D.claude_plans(), D.claude_plans(sys.argv[1]), D.kept_by_agent_tower()]))`;
    const given = '/given/plugin/data';
    /* A folder with a drive on Windows: from Python 3.13 on, os.path.isabs() there takes a path that starts with one
       slash and no drive for a relative one. */
    const NAMED = path.resolve('/x/named');
    const free = machine('rule-free'), named = machine('rule-named', { named: NAMED });
    eq(py(free, 'claude', body, [given]), [free.sup, free.sup, free.ap, given, free.sup],
      'the table is in Agent Tower\'s supervisors folder, whatever folder is given, and Claude Code\'s plans are in the folder given, else in Agent Tower\'s plugin folder');
    eq(py(named, 'claude', body, [given]), [NAMED, NAMED, named.ap, given, NAMED],
      'AGENT_TOWER_SUPERVISORS, set in a test, names the folder of the table outright, and leaves Claude Code\'s plans where they are');
  }

  /* ── A supervisor's request ── */
  {
    const m = machine('request');
    const plan = path.join(m.ap, M + '.json');
    fs.mkdirSync(m.ap, { recursive: true });
    fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Fix the parser', state: 'doing' }] }));
    fs.writeFileSync(path.join(m.sup, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [CX]: { manages: [M], at: 1, title: 'Codex supervisor', names: { [M]: 'Fix the build' }, paths: { [M]: plan }, since: { [M]: Date.now() } } },
      leads: { [M]: { lead: CX, term: 2, at: 1, why: 'first' } } }));
    const got = py(m, 'codex', `
import os, supervising as S
got = S.request_relay(${JSON.stringify(CX)}, ${JSON.stringify(M)}, "Run the tests.", wait=0.4)
left = sorted(os.listdir(os.path.join(sys.argv[1], "relay")))
print(json.dumps([got["outcome"], got["reason"], left]))`, [m.sup]);
    eq([got[0], /background process carries out such requests only while agentTower\.chat\.runInBackground is on .* otherwise a VS Code window that shows this supervisor carries them out/.test(got[1]), got[2]], ['untaken', true, []],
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
    const m = machine('relay');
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
      'steward-relay.py --close writes its request beside the table, with the source, the caller, via and the call');
    eq(/^Closed:/m.test(out), true, 'and prints the window\'s answer');
  }
};
