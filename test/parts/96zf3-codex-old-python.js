// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plugin's Python files in a CODEX_HOME whose copy in Codex's cache starts Node (src/engines/codex/plugin-python.js):
 * kept in what is staged while a codex program that may have started before that copy runs, on this machine or on
 * another machine sharing the home folder, and while that cannot be told; left out from the next look that finds none.
 * The copy in Codex's cache, which every conversation runs its hooks from, is never changed.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const old = require(path.join(dir, 'plugin-python.js'));
  const plugin = require(path.join(dir, 'plugin.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const HERE = pythons.nameOf('linux:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:pid:[4026531836]');
  const THERE = pythons.nameOf('linux:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:pid:[4026531836]');
  const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  const tree = (d) => {
    const out = [];
    const walk = (p, rel) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(path.join(p, e.name), r); else out.push(`${r}:${fs.readFileSync(path.join(p, e.name), 'utf8').length}`); } };
    walk(d, '');
    return out.sort();
  };
  const PY_HOOKS = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'python3 "${PLUGIN_ROOT}/hooks/run-event.py" "${PLUGIN_DATA}"' }] }] } };
  const NODE_HOOKS = { hooks: { Stop: [{ hooks: [{ type: 'command', command: '/h/.agent-tower/bin/run-node "${PLUGIN_ROOT}/hooks/run-event.js" "${PLUGIN_DATA}"' }] }] } };
  const NODE_MCP = { mcpServers: { work_plan: { command: '/h/.agent-tower/bin/run-node', args: ['./hooks/plan-mcp.js'], cwd: '.' } } };
  /* A CODEX_HOME whose cache holds a copy registered with `hooks` and `mcp`, the hooks' bytecode in the plan folder, and
     a Python on record for this machine and another one. */
  const home = (name, hooks = NODE_HOOKS, mcp = NODE_MCP) => {
    const h = tmp(name);
    const copy = path.join(names.cacheDir(h), '1.0.0');
    write(path.join(copy, '.codex-plugin', 'plugin.json'), '{"name":"agent-work-plan","version":"1.0.0"}\n');
    write(path.join(copy, 'hooks', 'hooks.json'), JSON.stringify(hooks));
    write(path.join(copy, '.mcp.json'), JSON.stringify(mcp));
    for (const f of ['run-event.py', 'run-event.js', 'plan-mcp.py', 'plan-mcp.js', 'run-python.sh']) write(path.join(copy, 'hooks', f), `${f}\n`);
    const plans = names.planDir(h);
    write(path.join(plans, old.PYCACHE, 'x.pyc'), 'bytecode');
    for (const m of [HERE, THERE]) pythons.writeRecord(plans, m, { launcher: ['python3'] });
    const look = (machine, list, now) => old.lookAtOldPython(h, { now, machine, starts: async () => list });
    return { h, copy, plans, look, pycache: () => fs.existsSync(path.join(plans, old.PYCACHE)), before: tree(copy) };
  };

  {
    const t = tmp('codex-old-python-none');
    eq([await old.lookAtOldPython(t, { starts: async () => [] }), old.keepsPython(t)], ['no copy', true], 'with no copy in Codex\'s cache there is nothing to wait for');
    const p = home('codex-old-python-registered', PY_HOOKS);
    eq([await p.look(HERE, [], 1000), fs.existsSync(path.join(p.plans, old.LEFT_FILE)), p.pycache(), old.keepsPython(p.h)], ['python registered', false, true, true],
      'while Codex\'s copy registers a .py nothing is recorded and the Python files stay');
    eq(old.registersPython(home('codex-old-python-mcp', NODE_HOOKS, { mcpServers: { work_plan: { command: 'python3', args: ['./hooks/plan-mcp.py'] } } }).copy), true,
      'an MCP server started as a .py counts as Python registered');
    const broken = home('codex-old-python-broken');
    fs.writeFileSync(path.join(broken.copy, 'hooks', 'hooks.json'), '{');
    eq(await broken.look(HERE, [], 1000), 'python registered', 'a copy whose hooks.json cannot be read counts as one that may register Python');
  }

  {
    const n = home('codex-old-python-wait');
    eq([await n.look(HERE, [], 1000), JSON.parse(fs.readFileSync(path.join(n.plans, old.LEFT_FILE), 'utf8')).at], ['recorded', 1000],
      'the first look at a copy that starts Node only records that moment');
    eq([await n.look(HERE, null, 2000), n.pycache(), old.keepsPython(n.h)], ['cannot tell', true, true],
      'when this machine\'s codex programs cannot be listed, the Python files stay');
    eq([await n.look(HERE, [999, 3000], 3000), n.pycache(), old.keepsPython(n.h)], ['running', true, true],
      'while a codex program that started before that moment runs here, they stay');
    eq([await n.look(HERE, [1001, 3500], 4000), n.pycache(), old.keepsPython(n.h)], ['other machines', true, true],
      'once none here started before it, they stay while the other machine with a Python on record has not found the same');
    eq([await n.look(THERE, [500], 5000), old.keepsPython(n.h)], ['running', true], 'and while one of its own started before it');
    eq([await n.look(THERE, [4500], 6000), n.pycache(), old.keepsPython(n.h), fs.readdirSync(n.plans).filter((f) => f.startsWith(old.CLEAR_PREFIX))],
      ['done', false, false, []], 'when it has, the hooks\' bytecode goes and what is staged from then on leaves the .py files out');
    eq([await n.look(HERE, [7000], 8000), tree(n.copy)], ['gone', n.before], 'later looks find it done, and Codex\'s copy was never changed');
  }

  {
    const n = home('codex-old-python-stale');
    await n.look(HERE, [], 1000);
    const day = 24 * 3600 * 1000;
    const stale = path.join(n.plans, pythons.DIR, THERE);
    const old40 = new Date(Date.now() - 40 * day);
    fs.utimesSync(stale, old40, old40);
    eq([await n.look(HERE, [1500], Date.now()), n.pycache()], ['done', false],
      'a machine whose Python record no machine rewrote within a month is not waited for');
  }

  {
    const n = home('codex-old-python-back');
    await n.look(HERE, [], 1000);
    fs.writeFileSync(path.join(n.copy, 'hooks', 'hooks.json'), JSON.stringify(PY_HOOKS));
    eq([await n.look(HERE, [], 2000), fs.existsSync(path.join(n.plans, old.LEFT_FILE)), old.keepsPython(n.h)], ['python registered', false, true],
      'a copy that registers Python again (an older build put its own back) takes the record away');
  }

  {
    const src = tmp('codex-old-python-source');
    write(path.join(src, '.agents', 'plugins', 'marketplace.json'), JSON.stringify({ name: names.MARKETPLACE, plugins: [{ name: names.PLUGIN, source: { source: 'local', path: './agent-work-plan' } }] }));
    write(path.join(src, 'agent-work-plan', '.codex-plugin', 'plugin.json'), '{"name":"agent-work-plan","version":"1.0.0"}\n');
    write(path.join(src, 'agent-work-plan', 'hooks', 'hooks.json'), JSON.stringify({ hooks: {} }));
    write(path.join(src, 'agent-work-plan', '.mcp.json'), JSON.stringify({ mcpServers: {} }));
    for (const f of ['a.py', 'a.js', 'b.js', 'run-python.sh']) write(path.join(src, 'agent-work-plan', 'hooks', f), `${f}\n`);
    write(path.join(src, 'agent-work-plan', 'vendor', 'lib', 'core.py'), 'x\n');
    const staged = (name, withPython) => {
      const stage = path.join(tmp(name), 'codex');
      plugin.stageMarketplace(stage, { source: src, python: plugin.SHIPPED_PYTHON, platform: 'win32', withPython });
      return fs.readdirSync(path.join(stage, 'agent-work-plan', 'hooks')).concat(fs.readdirSync(path.join(stage, 'agent-work-plan', 'vendor', 'lib'))).sort();
    };
    eq([staged('codex-old-python-stage-with', true), staged('codex-old-python-stage-without', false)],
      [['a.js', 'a.py', 'b.js', 'core.py', 'hooks.json', 'run-python.sh'], ['a.js', 'b.js', 'core.py', 'hooks.json']],
      'a copy staged without Python leaves out each .py with a .js beside it and run-python.sh, and keeps a .py with no Node form');
    write(path.join(src, 'agent-work-plan', 'hooks', 'c.py'), 'c\n');
    eq([old.leftOut(path.join(src, 'agent-work-plan')), staged('codex-old-python-stage-pyleft', false)],
      [['hooks/a.py'], ['a.js', 'b.js', 'c.py', 'core.py', 'hooks.json', 'run-python.sh']], 'and keeps run-python.sh while a .py with no .js beside it is left in hooks/');
  }
};
