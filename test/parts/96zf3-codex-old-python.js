// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plugin's Python files in a CODEX_HOME whose copy in Codex's cache starts Node (src/engines/codex/plugin-python.js):
 * kept in what is staged while a codex program that may have started before that copy runs, on this machine or on
 * another machine sharing the home folder, and while that cannot be told; left out from the next look that finds none.
 * The copy in Codex's cache, which every conversation runs its hooks from, is never changed. A copy staged while they
 * are kept takes them from the copy in Codex's cache that plugin/install replaces, as they were there, and never from
 * the plugin this extension carries, which may have none or others.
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

  /* ── the Python files of a staged copy come from the copy in Codex's cache it replaces, never from the plugin here ── */
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const P = names.PLUGIN;
  const posix = process.platform !== 'win32';
  /* Whether `rel`, a path in the plugin's folder, is one of its Python files: a .py under hooks/ or vendor/, or
     hooks/run-python.sh. */
  const isPy = (rel) => /^(hooks|vendor)\//.test(rel) && (rel.endsWith('.py') || rel === 'hooks/run-python.sh');
  const files = (d) => {
    const out = [];
    const walk = (p, rel) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) walk(path.join(p, e.name), r); else out.push(r); } };
    walk(d, '');
    return out.sort();
  };
  const at = (d, rel) => path.join(d, ...rel.split('/'));
  /* The Python files of plugin folder `d`, each with its content, in path order. */
  const pyOf = (d) => Object.fromEntries(files(d).filter(isPy).map((r) => [r, fs.readFileSync(at(d, r), 'utf8')]));
  /* The plugin this extension carries, without any of its Python files, and with `py` (path: content) added. */
  const sourceOf = (name, py = {}) => {
    const d = path.join(tmp(name), 'codex-plugin');
    const base = path.join(plugin.SOURCE, P);
    fs.cpSync(plugin.SOURCE, d, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) && !isPy(path.relative(base, p).split(path.sep).join('/')) });
    for (const [rel, text] of Object.entries(py)) write(at(path.join(d, P), rel), text);
    return d;
  };
  /* The Python files of the copy an earlier build had Codex install, in path order: its hooks and MCP server, a module
     they import, a script the plugin no longer has, run-python.sh and the skill search's library. */
  const OLD_PY = { 'hooks/plan-mcp.py': 'old plan-mcp\n', 'hooks/plan_common.py': 'old plan_common\n', 'hooks/retired.py': 'old retired\n',
    'hooks/run-event.py': 'old run-event\n', 'hooks/run-python.sh': '#!/bin/sh\necho old\n', 'vendor/skillfind/skillfind/core.py': 'old core\n' };
  /* A CODEX_HOME whose cache holds, at the version this extension carries, the copy an earlier build staged: hooks and
     MCP server on Python, a .js of its own, and the Python files `py`. */
  const codexHome = (name, py = OLD_PY) => {
    const h = tmp(name);
    const copy = path.join(names.cacheDir(h), plugin.pluginVersion());
    write(path.join(copy, '.codex-plugin', 'plugin.json'), JSON.stringify({ name: P, version: plugin.pluginVersion() }));
    write(path.join(copy, 'hooks', 'hooks.json'), JSON.stringify(PY_HOOKS));
    write(path.join(copy, '.mcp.json'), JSON.stringify({ mcpServers: { work_plan: { command: 'python3', args: ['./hooks/plan-mcp.py'], cwd: '.' } } }));
    write(path.join(copy, 'hooks', 'run-event.js'), 'old run-event.js\n');
    for (const [rel, text] of Object.entries(py)) write(at(copy, rel), text);
    if (posix && py['hooks/run-python.sh']) fs.chmodSync(at(copy, 'hooks/run-python.sh'), 0o755);
    return h;
  };
  /* Installs the plugin in `source` into CODEX_HOME `h` through the stand-in app-server, whose plugin/install puts the
     staged copy in place of the one in its cache as Codex does; resolves to the staged copy and the cached one. */
  const installInto = async (h, source) => {
    const aph = tmp(`${path.basename(h)}-tower`);
    await plugin.withAppServer({ program: process.execPath, args: [fakeServer, 'app-server'], env: { ...process.env, FAKE_CODEX_EXTRA: extra }, home: h },
      (server) => plugin.install({ server, home: h, source, python: plugin.SHIPPED_PYTHON, load: true, agentTowerHome: aph, cacheStarts: async () => [] }));
    return { staged: path.join(names.stageDir(aph), P), cached: path.join(names.cacheDir(h), plugin.pluginVersion(source)) };
  };
  /* Whether file `f` is there and, on Linux and macOS, may be run. */
  const runs = (f) => { try { return (!posix || (fs.statSync(f).mode & 0o111) !== 0) && fs.statSync(f).isFile(); } catch (_) { return false; } };

  {
    const src = sourceOf('codex-old-python-src-none');
    const h = codexHome('codex-old-python-carry');
    const { staged, cached } = await installInto(h, src);
    eq([files(path.join(src, P)).filter(isPy), pyOf(staged), pyOf(cached), runs(at(cached, 'hooks/run-python.sh')), old.keepsPython(h)],
      [[], OLD_PY, OLD_PY, true, true],
      'with no Python file in the plugin here, the copy staged and the one Codex installs in place of the old copy keep each of the old copy\'s Python files as it was, run-python.sh still runnable');
    eq([fs.readFileSync(at(cached, 'hooks/run-event.js'), 'utf8') === fs.readFileSync(at(path.join(src, P), 'hooks/run-event.js'), 'utf8'),
      plugin.installState(h, { source: src }).current], [true, true], 'the rest of the copy is the plugin here, and Codex\'s copy counts as this one');
  }

  {
    const src = sourceOf('codex-old-python-src-own', { 'hooks/run-event.py': 'run-event of the plugin here\n', 'hooks/only-here.py': 'only here\n',
      'hooks/run-python.sh': '#!/bin/sh\necho here\n', 'vendor/skillfind/skillfind/core.py': 'core of the plugin here\n' });
    const { staged, cached } = await installInto(codexHome('codex-old-python-carry-own'), src);
    eq([pyOf(staged), pyOf(cached)], [OLD_PY, OLD_PY],
      'with Python files in the plugin here as well, the staged copy takes those of the old copy, and none of the plugin\'s own');
    eq(plugin.sourceDigest(src), plugin.sourceDigest(sourceOf('codex-old-python-src-none2')), 'and whether the plugin here has Python files makes no difference to its digest');
  }

  {
    const src = sourceOf('codex-old-python-src-none3');
    const h = codexHome('codex-old-python-done');
    write(path.join(names.planDir(h), old.LEFT_FILE), `${JSON.stringify({ at: 1000, done: true })}\n`);
    const { staged, cached } = await installInto(h, src);
    eq([old.keepsPython(h), pyOf(staged), pyOf(cached)], [false, {}, {}],
      'once no codex program that may run the Python files is left, the staged copy and Codex\'s have none of them');
  }

  {
    const src = sourceOf('codex-old-python-src-own2', { 'hooks/run-event.py': 'run-event of the plugin here\n', 'hooks/run-python.sh': '#!/bin/sh\n' });
    const h = codexHome('codex-old-python-none-left', {});
    const { staged, cached } = await installInto(h, src);
    eq([old.keepsPython(h), pyOf(staged), pyOf(cached)], [true, {}, {}],
      'an old copy that holds no Python file, as one staged without them, gives none, and none come from the plugin here');
  }

  {
    const copy = path.join(tmp('codex-old-python-files'), P);
    for (const rel of ['hooks/a.py', 'hooks/a.js', 'hooks/run-python.sh', 'hooks/__pycache__/a.cpython-312.pyc', 'vendor/lib/core.py', 'vendor/lib/__pycache__/core.py',
      'skills/s/tool.py', 'run-python.sh']) write(at(copy, rel), `${rel}\n`);
    eq(old.pythonFiles(copy), ['hooks/a.py', 'hooks/run-python.sh', 'vendor/lib/core.py'],
      'the Python files are each .py under hooks/ and vendor/ and hooks/run-python.sh, without Python\'s bytecode folders');
    const stage = path.join(tmp('codex-old-python-stage-from'), 'codex');
    const src = sourceOf('codex-old-python-src-stage', { 'skills/s/tool.py': 'a file of a skill\n' });
    plugin.stageMarketplace(stage, { source: src, python: plugin.SHIPPED_PYTHON, platform: 'win32', pythonFrom: copy });
    const bare = path.join(tmp('codex-old-python-stage-bare'), 'codex');
    plugin.stageMarketplace(bare, { source: src, python: plugin.SHIPPED_PYTHON, platform: 'win32' });
    eq([pyOf(path.join(stage, P)), pyOf(path.join(bare, P)), fs.existsSync(at(path.join(bare, P), 'skills/s/tool.py'))],
      [{ 'hooks/a.py': 'hooks/a.py\n', 'hooks/run-python.sh': 'hooks/run-python.sh\n', 'vendor/lib/core.py': 'vendor/lib/core.py\n' }, {}, true],
      'staging takes the Python files from the folder it is given and from nowhere else; a .py outside hooks/ and vendor/ is a file of the plugin like any other');
  }
};
