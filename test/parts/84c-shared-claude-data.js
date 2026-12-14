// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the work plan plugin keeps Claude Code's plans and where the supervisors' table is
 * (shared/plugin/hooks/claude_data.py): the plugin's data folder under its one name, and supervisors/ of the shared
 * folder. What the hooks are handed, what plan-row.py writes, what steward.py reads and the table that Claude Code's and
 * Codex's plugins find all end up there.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SID = '5e5e5e5e-1111-4222-8333-444455556666';

module.exports = async ({ eq, note, tmp, root, claudeData }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the data folder checks were not run'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const plugin = (agent) => {
    const hooks = path.join(tmp(`claude-data-${agent}`), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    fs.copyFileSync(path.join(shared, agent, 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
    return hooks;
  };
  const claude = plugin('claude'), codex = plugin('codex');
  const env = (config, home, more = {}) => {
    const e = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home, CLAUDE_PLUGIN_DATA: '', PLUGIN_DATA: '', ...more };
    if (!more.AGENT_TOWER_SUPERVISORS) delete e.AGENT_TOWER_SUPERVISORS;
    return e;
  };
  const py = (hooks, e, body, args = []) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, os, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\n${body}`, ...args],
      { encoding: 'utf8', env: e });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-600) }; }
  };
  const run = (hooks, e, script, args) => cp.spawnSync(python, ['-B', path.join(hooks, script), ...args], { encoding: 'utf8', env: e, input: '' });

  const config = tmp('claude-data-config'), home = tmp('claude-data-shared');
  const data = claudeData(config);
  const sup = path.join(home, 'supervisors');
  {
    const r = py(claude, env(config, home), `import claude_data as c
print(json.dumps([c.NAME, c.folder_in(sys.argv[1]), c.folder(), c.supervisors(), c.supervisors(sys.argv[2]), c.claude_plans(), c.claude_plans(sys.argv[2])]))`,
    [path.join(config, 'plugins', 'data'), '/given/data']);
    eq(r, [claudeData.names.name, data, data, sup, sup, data, '/given/data'],
      'the plugin\'s data folder is the one of its name, the table is in supervisors/ of the shared folder whatever folder a hook is given, '
      + 'and Claude Code\'s plans are in the folder given, else the plugin\'s');
    const named = tmp('claude-data-named');
    eq([py(claude, env(config, home, { AGENT_TOWER_SUPERVISORS: named }), 'import claude_data as c\nprint(json.dumps(c.supervisors()))'),
      py(claude, env(config, home, { AGENT_TOWER_SUPERVISORS: 'relative' }), 'import claude_data as c\nprint(json.dumps(c.supervisors()))')], [named, sup],
    'AGENT_TOWER_SUPERVISORS, set in a test, names the folder of the table outright when it is absolute');
  }
  {
    const got = py(claude, env(config, home), `sys.argv = ["hook", sys.argv[1]]
import plan_common, steward_table
print(json.dumps([plan_common.data_dir(), steward_table.claude_data_dir()]))`, [data]);
    const fromCodex = py(codex, env(config, home), 'import steward_table\nprint(json.dumps(steward_table.claude_data_dir()))');
    const written = run(claude, env(config, home), 'plan-row.py', [path.join(data, `${SID}.json`), 'add', 'todo', 'Check the folder']);
    eq([got, fromCodex, written.status, fs.existsSync(path.join(data, `${SID}.json`))], [[data, sup], sup, 0, true],
      'a hook uses the data folder it is handed, Claude Code\'s and Codex\'s table readers find the supervisors folder, and plan-row.py writes the plan where it is named');
    fs.mkdirSync(sup, { recursive: true });
    fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} }));
    const early = py(claude, env(config, home), `given, hooks, empty_home = sys.argv[1:4]
sys.argv = ["steward.py", given]
import importlib.util
spec = importlib.util.spec_from_file_location("steward_hook", os.path.join(hooks, "steward.py"))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
first = m.nothing_to_say(["steward.py", given])
os.environ["AGENT_WORK_PLAN_HOME"] = empty_home
print(json.dumps([first, m.nothing_to_say(["steward.py", given])]))`, [data, claude, tmp('claude-data-empty')]);
    eq(early, [false, true], 'steward.py handed the plugin\'s data folder finds the supervisors\' table in the supervisors folder, and says nothing when '
      + 'there is no table');
  }
};
