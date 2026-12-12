// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which folder is Claude Code Plus's plugin data folder (shared/plugin/hooks/claude_data.py): the folder under the new
 * name once it has the mark, else the one under the earlier name. claude_data.py's own functions are checked with only the
 * earlier folder, with both and no mark, and after the move. Before and after the move, what the hooks are handed, what
 * plan-row.py writes, what steward.py reads and the supervisors' table that Claude Code's and Codex's plugins find all
 * end up in the folder in use.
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
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    fs.copyFileSync(path.join(shared, agent, 'plan_agent.py'), path.join(hooks, 'plan_agent.py'));
    return hooks;
  };
  const claude = plugin('claude'), codex = plugin('codex');
  const { name, earlier, mark } = claudeData.names;
  const env = (config) => ({ ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, CLAUDE_PLUGIN_DATA: '', PLUGIN_DATA: '' });
  const py = (hooks, config, body, args = []) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, os, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\n${body}`, ...args],
      { encoding: 'utf8', env: env(config) });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-600) }; }
  };
  const run = (hooks, config, script, args) => cp.spawnSync(python, ['-B', path.join(hooks, script), ...args], { encoding: 'utf8', env: env(config), input: '' });
  /* A configuration folder in one of three states: only the earlier folder; both, the new one without the mark (as
     Claude Code leaves it when a conversation of the plugin under its new marketplace name runs before the move); and
     after the move. */
  const state = (kind) => {
    const config = tmp(`claude-data-${kind}`), data = path.join(config, 'plugins', 'data');
    fs.mkdirSync(path.join(data, earlier), { recursive: true });
    if (kind === 'both') fs.mkdirSync(path.join(data, name), { recursive: true });
    if (kind === 'moved') claudeData(config);
    return { config, data, old: path.join(data, earlier), now: path.join(data, name) };
  };

  {
    const got = ['only', 'both', 'moved'].map((kind) => {
      const s = state(kind);
      const r = py(claude, s.config, `import claude_data as c
d = sys.argv[1]
print(json.dumps([c.folder_in(d), c.folder(), c.followed(os.path.join(d, sys.argv[2], "relay", "x.json")),
  c.followed(os.path.join(d, sys.argv[3], "y.json")), c.followed("/somewhere/else/z.json"), c.followed("")]))`, [s.data, earlier, name]);
      const use = kind === 'moved' ? s.now : s.old;
      return JSON.stringify(r) === JSON.stringify([use, use, path.join(use, 'relay', 'x.json'), path.join(use, 'y.json'), '/somewhere/else/z.json', ''])
        ? kind : `${kind}: ${JSON.stringify(r)}`;
    });
    eq(got, ['only', 'both', 'moved'], 'the earlier folder is in use when it is the only one and when both exist without the mark, and the new one '
      + 'once it has the mark; a path into either goes to the folder in use, and any other path stays as it is');
  }

  {
    const got = {};
    for (const kind of ['only', 'moved']) {
      const s = state(kind);
      const given = kind === 'moved' ? s.old : s.now;
      got[kind] = py(claude, s.config, `sys.argv = ["hook", sys.argv[1]]
import plan_common, steward_table
print(json.dumps([plan_common.data_dir(), steward_table.claude_data_dir()]))`, [given]);
      got[`${kind} codex`] = py(codex, s.config, 'import steward_table\nprint(json.dumps(steward_table.claude_data_dir()))');
      const use = kind === 'moved' ? s.now : s.old;
      const written = run(claude, s.config, 'plan-row.py', [path.join(given, `${SID}.json`), 'add', 'todo', 'Check the move']);
      got[`${kind} row`] = [written.status, fs.existsSync(path.join(use, `${SID}.json`)), fs.existsSync(path.join(kind === 'moved' ? s.old : s.now, `${SID}.json`))];
      got[`${kind} use`] = use;
    }
    const s = state('moved');
    eq([got.only, got['only codex'], got['only row'], got.moved, got['moved codex'], got['moved row']],
      [[got['only use'], got['only use']], got['only use'], [0, true, false], [got['moved use'], got['moved use']], got['moved use'], [0, true, false]],
      'a hook handed either name, Claude Code\'s and Codex\'s table readers, and plan-row.py given a plan in the other folder all use the folder in '
      + 'use, with only the earlier folder and after the move');
    fs.writeFileSync(path.join(s.now, 'stewards.json'), JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} }));
    const early = py(claude, s.config, `given, hooks, empty = sys.argv[1:4]
sys.argv = ["steward.py", given]
import importlib.util
spec = importlib.util.spec_from_file_location("steward_hook", os.path.join(hooks, "steward.py"))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps([m.nothing_to_say(["steward.py", given]), m.nothing_to_say(["steward.py", empty])]))`, [s.old, claude, tmp('no-table')]);
    eq(early, [false, true], 'steward.py handed the earlier folder after the move finds the supervisors\' table in the new one, and still says nothing '
      + 'for a folder with no table');
    eq(fs.existsSync(path.join(s.now, mark)), true, 'the moved folder keeps its mark');
  }
};
