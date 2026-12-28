// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the work plan plugin keeps Claude Code's plans and where the supervisors' table is
 * (shared/plugin/hooks/claude_data.js): the plugin's data folder under its one name, and supervisors/ of the shared
 * folder. What the hooks are handed, what plan-row.js writes, what steward.js reads and the table that Claude Code's and
 * Codex's plugins find all end up there. Each plugin is a copy of the one this repository ships (node build/copies.js
 * makes it from shared/plugin/).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const SID = '5e5e5e5e-1111-4222-8333-444455556666';

module.exports = async ({ eq, tmp, root, claudeData }) => {
  const plugin = (agent) => {
    const dir = tmp(`claude-data-${agent}`);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), dir, { recursive: true });
    return path.join(dir, 'hooks');
  };
  const claude = plugin('claude'), codex = plugin('codex');
  const env = (config, home, more = {}) => {
    const e = { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home, CLAUDE_PLUGIN_DATA: '', PLUGIN_DATA: '', ...more };
    if (!more.AGENT_TOWER_SUPERVISORS) delete e.AGENT_TOWER_SUPERVISORS;
    return e;
  };
  /* `body` run by Node with m(name) the hooks folder's module `name`; its arguments are process.argv.slice(1), the
     command line a hook is given when it is not run as a script. What it prints is read as JSON. */
  const js = (hooks, e, body, args = []) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const path = require('path');
const m = (name) => require(path.join(${JSON.stringify(hooks)}, name + '.js'));
const out = (v) => process.stdout.write(JSON.stringify(v) + '\\n');
${body}`, ...args], { encoding: 'utf8', env: e });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-600) }; }
  };
  const run = (hooks, e, script, args) => cp.spawnSync(process.execPath, [path.join(hooks, script), ...args], { encoding: 'utf8', env: e, input: '' });

  const config = tmp('claude-data-config'), home = tmp('claude-data-shared');
  const data = claudeData(config);
  const sup = path.join(home, 'supervisors');
  {
    const r = js(claude, env(config, home), `const c = m('claude_data');
const [given, other] = process.argv.slice(1);
out([c.NAME, c.folder_in(given), c.folder(), c.supervisors(), c.supervisors(other), c.claude_plans(), c.claude_plans(other)]);`,
    [path.join(config, 'plugins', 'data'), '/given/data']);
    eq(r, [claudeData.names.name, data, data, sup, sup, data, '/given/data'],
      'the plugin\'s data folder is the one of its name, the table is in supervisors/ of the shared folder whatever folder a hook is given, '
      + 'and Claude Code\'s plans are in the folder given, else the plugin\'s');
    const named = tmp('claude-data-named');
    eq([js(claude, env(config, home, { AGENT_TOWER_SUPERVISORS: named }), "out(m('claude_data').supervisors());"),
      js(claude, env(config, home, { AGENT_TOWER_SUPERVISORS: 'relative' }), "out(m('claude_data').supervisors());")], [named, sup],
    'AGENT_TOWER_SUPERVISORS, set in a test, names the folder of the table outright when it is absolute');
  }
  {
    const got = js(claude, env(config, home), "out([m('plan_common').data_dir(), m('steward_table').claude_data_dir()]);", [data]);
    const fromCodex = js(codex, env(config, home), "out(m('steward_table').claude_data_dir());");
    const written = run(claude, env(config, home), 'plan-row.js', [path.join(data, `${SID}.json`), 'add', 'todo', 'Check the folder']);
    eq([got, fromCodex, written.status, fs.existsSync(path.join(data, `${SID}.json`))], [[data, sup], sup, 0, true],
      'a hook uses the data folder it is handed, Claude Code\'s and Codex\'s table readers find the supervisors folder, and plan-row.js writes the plan where it is named');
    fs.mkdirSync(sup, { recursive: true });
    fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} }));
    const early = js(claude, env(config, home), `const [given, emptyHome] = process.argv.slice(1);
const s = m('steward');
const first = s.nothing_to_say(['steward.js', given]);
process.env.AGENT_WORK_PLAN_HOME = emptyHome;
out([first, s.nothing_to_say(['steward.js', given])]);`, [data, tmp('claude-data-empty')]);
    eq(early, [false, true], 'steward.js handed the plugin\'s data folder finds the supervisors\' table in the supervisors folder, and says nothing when '
      + 'there is no table');
  }
};
