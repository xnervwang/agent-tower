// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Installing the work plan plugin into Antigravity (src/engines/antigravity/plugin.js): the whole plugin goes into
 * <Antigravity's folder>/config/plugins/agent-work-plan, put in place by two renames, with a marker file that says it is
 * Agent Tower's; a folder of that name without the marker is someone else's and is left alone. Turning it off writes
 * `disabled` in its own plugin.json only, the user's config.json is never written by an install, and an uninstall takes
 * out of config.json only the plugin's own entry, and only from a file it can parse.
 *
 * Windows of two builds of Agent Tower, each carrying another plugin, install in turn for twenty rounds: once the newer
 * build's copy is in place the older build's installs leave it, whichever of the two installed first. Two builds that
 * cannot be put in order leave the copy in place while the process that put it there runs, and replace it once it does
 * not; a build run from the folder the copy was put from replaces it, as does any build over a copy whose marker names no
 * build. Versions and times are made up.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const CONV = 'c0ffee00-0000-4000-8000-0000000000d4';

module.exports = async ({ eq, tmp, root }) => {
  const plugin = require(path.join(root, 'src', 'engines', 'antigravity', 'plugin.js'));
  const { planDirFor, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const PY = Object.freeze({ launcher: Object.freeze(['python3']), executable: '/usr/bin/python3', version: '3.11.4' });
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const fresh = (name) => path.join(tmp(name), '.gemini');
  const commandsOf = (dir) => {
    const h = json(path.join(dir, 'hooks.json')) || {};
    const out = [];
    for (const g of Object.values(h)) {
      for (const [event, list] of Object.entries(g || {})) {
        if (!Array.isArray(list)) continue;
        for (const x of list) for (const y of (x.hooks || [x])) if (y && y.command) out.push([event, y.command]);
      }
    }
    return out;
  };

  {
    const user = tmp('agy-install-user');
    const agent = AGENTS.find((a) => a.engine === 'antigravity');
    const home = plugin.homeIn({}, user);
    eq([home, plugin.planDir(home), plugin.pluginDir(home)],
      [path.join(user, '.gemini'), planDirFor(agent, { env: {}, home: user }), path.join(user, '.gemini', 'config', 'plugins', 'agent-work-plan')],
      'the plugin goes in ~/.gemini/config/plugins/agent-work-plan, and its plans folder is the one the window reads (engine-source.js AGENTS)');
  }

  /* An install into a home with nothing in it, on Linux. */
  {
    const home = fresh('agy-install');
    const before = plugin.status({ home, python: PY, platform: 'linux', machine: 'm1' });
    const r = await plugin.install({ home, python: PY, platform: 'linux', machine: 'm1' });
    const dir = plugin.pluginDir(home);
    const leftovers = fs.readdirSync(path.dirname(dir)).filter((n) => n !== 'agent-work-plan');
    const marker = json(path.join(dir, plugin.MARKER));
    const m = json(path.join(dir, 'plugin.json'));
    const mcp = json(path.join(dir, 'mcp_config.json'));
    eq([before.installed, r.changed, r.loaded, leftovers, !!marker && marker.by, m && m.name, m && m.disabled, fs.existsSync(path.join(home, 'config', 'config.json'))],
      [false, true, true, [], 'agent-tower', 'agent-work-plan', undefined, false],
      'an install puts the plugin in place with its marker and nothing beside it, starts it enabled, and writes no config.json');
    eq([commandsOf(dir).every(([, c]) => c === '/bin/sh ./hooks/run-python.sh --pythons ../../../plugins/data/agent-work-plan-agent-tower/pythons ./hooks/run-event.py'),
      commandsOf(dir).length, mcp.mcpServers.work_plan.command, mcp.mcpServers.work_plan.args,
      read(path.join(plugin.planDir(home), 'pythons', 'm1')) !== null, fs.existsSync(path.join(dir, 'skills', 'maintain', 'SKILL.md'))],
    [true, 4, '/bin/sh', ['${PLUGIN_ROOT}/hooks/run-python.sh', '--pythons', '${PLUGIN_ROOT}/../../../plugins/data/agent-work-plan-agent-tower/pythons', '${PLUGIN_ROOT}/hooks/plan-mcp.py'], true, true],
    'on Linux every hook and the MCP server start run-python.sh, which reads the Python this machine recorded in the plans folder');
    const st = plugin.status({ home, python: PY, platform: 'linux', machine: 'm1' });
    eq([st.installed, st.ours, st.current, st.loaded], [true, true, true, true], 'status() then finds this build\'s copy, current and loaded');
    const inode = fs.statSync(dir).ino;
    const again = await plugin.install({ home, python: PY, platform: 'linux', machine: 'm1' });
    eq([again.changed, fs.statSync(dir).ino === inode], [false, true], 'an install that finds the same copy in place leaves it as it is');

    /* Turned off, it stays off through an install that keeps the load setting, and back on again. */
    const off = plugin.setLoaded({ home, enabled: false });
    const offState = plugin.status({ home });
    await plugin.install({ home, python: { ...PY, executable: '/opt/py/bin/python3' }, platform: 'linux', machine: 'm1' });
    const kept = json(path.join(dir, 'plugin.json')).disabled;
    const on = plugin.setLoaded({ home, enabled: true });
    eq([off, offState.loaded, kept, on, json(path.join(dir, 'plugin.json')).disabled, plugin.status({ home }).loaded],
      [{ enabled: false }, false, true, { enabled: true }, undefined, true],
      'setLoaded(false) writes disabled in its own plugin.json, an install keeps it off, and setLoaded(true) takes it out again');

    /* The user's own choice in config.json wins over the plugin's, and an install leaves config.json as it was. */
    const config = path.join(home, 'config', 'config.json');
    const text = '{\n  "theme": "dark",\n  "plugins": {\n    "agent-work-plan": { "enabled": false },\n    "other": { "enabled": true }\n  }\n}\n';
    fs.writeFileSync(config, text);
    await plugin.install({ home, python: PY, platform: 'linux', machine: 'm1', load: true });
    eq([plugin.status({ home }).loaded, plugin.status({ home }).configEntry, read(config)], [false, false, text],
      'while config.json turns the plugin off, status() says it is not loaded, and an install leaves config.json alone');

    /* The uninstall: the plugin's folder and its entry in config.json go, the plans and the rest of config.json stay. */
    fs.mkdirSync(plugin.planDir(home), { recursive: true });
    const plan = path.join(plugin.planDir(home), `${CONV}.json`);
    fs.writeFileSync(plan, '{"nodes":[]}');
    const u = plugin.uninstall({ home });
    const after = json(config);
    eq([u.removed, u.config, fs.existsSync(dir), fs.existsSync(plan), after && after.theme, after && after.plugins],
      [true, 'removed', false, true, 'dark', { other: { enabled: true } }],
      'an uninstall removes the plugin\'s folder and its entry in config.json, and keeps the plans and the rest of config.json');
    eq(plugin.uninstall({ home }), { removed: false, config: 'none', plans: plugin.planDir(home) }, 'and a second uninstall finds nothing to remove');
  }

  /* A folder of the same name that is not Agent Tower's is never replaced or removed. */
  {
    const home = fresh('agy-foreign');
    const dir = plugin.pluginDir(home);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'plugin.json'), '{"name":"agent-work-plan","version":"9.9.9"}');
    const r = await plugin.install({ home, python: PY, platform: 'linux', machine: 'm1' });
    const st = plugin.status({ home });
    const u = plugin.uninstall({ home });
    eq([r.skipped, read(path.join(dir, 'plugin.json')), st.installed, st.ours, u.removed, fs.existsSync(dir)],
      ['foreign', '{"name":"agent-work-plan","version":"9.9.9"}', true, false, false, true],
      'a plugin folder of the same name without the marker is left in place by the install and the uninstall, and status() says it is not ours');
    eq([plugin.setLoaded({ home, enabled: false }), read(path.join(dir, 'plugin.json'))],
      [{ enabled: false, skipped: 'foreign' }, '{"name":"agent-work-plan","version":"9.9.9"}'], 'and setLoaded() does not write in it');
  }

  /* config.json with comments, or without the plugin's entry, is not rewritten by the uninstall. */
  {
    const home = fresh('agy-hujson');
    await plugin.install({ home, python: PY, platform: 'linux', machine: 'm1' });
    const config = path.join(home, 'config', 'config.json');
    const commented = '{\n  // set by me\n  "plugins": { "agent-work-plan": { "enabled": false } },\n}\n';
    fs.writeFileSync(config, commented);
    const u = plugin.uninstall({ home });
    eq([u.removed, u.config, read(config)], [true, 'unparsed', commented], 'a config.json it cannot parse is left as it was, and the uninstall says so');
    const home2 = fresh('agy-no-entry');
    await plugin.install({ home: home2, python: PY, platform: 'linux', machine: 'm1' });
    const plain = '{"plugins":{"other":{"enabled":false}}}';
    fs.writeFileSync(path.join(home2, 'config', 'config.json'), plain);
    eq([plugin.uninstall({ home: home2 }).config, read(path.join(home2, 'config', 'config.json'))], ['none', plain], 'and one without its entry is not written either');
  }

  /* No Python here or on any other machine: the copy keeps no hooks, no MCP server and no skills. */
  {
    const home = fresh('agy-no-python');
    const r = await plugin.install({ home, python: null, platform: 'linux', machine: 'm1' });
    const dir = plugin.pluginDir(home);
    eq([r.changed, json(path.join(dir, 'hooks.json')), json(path.join(dir, 'mcp_config.json')), fs.existsSync(path.join(dir, 'skills')), r.python],
      [true, {}, { mcpServers: {} }, false, 'no python'], 'with no Python the copy has no hooks, no MCP server and no skills');
  }

  /* On Windows the hooks are run with the launcher found, and the MCP server with its interpreter. */
  {
    const home = fresh('agy-windows');
    const py = { launcher: ['py', '-3'], executable: 'C:\\Python312\\python.exe', version: '3.12.1' };
    await plugin.install({ home, python: py, platform: 'win32', machine: 'm1' });
    const dir = plugin.pluginDir(home);
    const mcp = json(path.join(dir, 'mcp_config.json'));
    eq([commandsOf(dir).map(([, c]) => c), mcp.mcpServers.work_plan.command, mcp.mcpServers.work_plan.args, json(path.join(dir, 'hooks', 'launcher.json'))],
      [Array(4).fill('py -3 ./hooks/run-event.py'), py.executable, ['${PLUGIN_ROOT}/hooks/plan-mcp.py'], { row: ['py', '-3'] }],
      'on Windows each hook runs the launcher found, the MCP server its interpreter, and launcher.json names the launcher for the row command');
  }

  /* ── Two builds that carry different plugins, taking turns ── */
  {
    /* A copy of the plugin's source with `mark` added to one of its scripts, so that its digest is another. */
    const sourceWith = (name, mark) => {
      const d = path.join(tmp(name), plugin.PLUGIN);
      fs.cpSync(plugin.SOURCE, d, { recursive: true, filter: (f) => !f.includes(`${path.sep}__pycache__`) });
      if (mark) fs.appendFileSync(path.join(d, 'hooks', 'run-event.py'), `\n# ${mark}\n`);
      return d;
    };
    const srcA = sourceWith('agy-mix-src-a', '');
    const srcB = sourceWith('agy-mix-src-b', 'the other build');
    const roots = { a: tmp('agy-mix-root-a'), b: tmp('agy-mix-root-b') };
    const builds = {
      older: { version: '2.0.0', installed: 1000, id: 'aaaaaaaaaaaa.20261220T000000000Z', root: roots.a },
      newer: { version: '2.0.0', installed: 2000, id: 'bbbbbbbbbbbb.20261220T010000000Z', root: roots.b },
      tieA: { version: '2.0.0', installed: 0, id: '', root: roots.a },
      tieB: { version: '2.0.0', installed: 0, id: '', root: roots.b },
    };
    const opts = (home, source, build) => ({ home, source, build, python: PY, platform: 'linux', machine: 'm1' });
    const state = (home) => {
      const dir = plugin.pluginDir(home);
      const m = json(path.join(dir, plugin.MARKER)) || {};
      return { ino: fs.statSync(dir).ino, digest: m.digest, by: m.build ? m.build.id || m.build.root : null };
    };
    /* Twenty rounds of `first` then `second` installing; how many installs replaced the copy, and what each returned. */
    const rounds = async (home, first, second) => {
      let replaced = 0;
      const said = [];
      for (let i = 0; i < 20; i++) {
        for (const [source, build] of [first, second]) {
          const before = state(home).ino;
          const r = await plugin.install(opts(home, source, build));
          if (state(home).ino !== before) replaced++;
          said.push(r.changed ? 'changed' : r.newer ? 'newer' : r.tied ? 'tied' : 'same');
        }
      }
      return { replaced, said: [...new Set(said)].sort() };
    };

    for (const order of ['older first', 'newer first']) {
      const home = fresh(`agy-mix-${order.replace(' ', '-')}`);
      const old = [srcA, builds.older], neu = [srcB, builds.newer];
      const [first, second] = order === 'older first' ? [old, neu] : [neu, old];
      await plugin.install(opts(home, ...first));
      await plugin.install(opts(home, ...second));
      const placed = state(home);
      const turns = await rounds(home, old, neu);
      const left = await plugin.install(opts(home, ...old));
      eq([placed.digest === plugin.sourceDigest(srcB), placed.by, turns.replaced, turns.said, state(home).ino === placed.ino, left.newer && left.newer.id, left.newer && left.newer.installed],
        [true, builds.newer.id, 0, ['newer', 'same'], true, builds.newer.id, 2000],
        `${order}: the newer build's copy is in place, with its build in the marker, and twenty rounds of both builds installing replace it no more; the older build is told which build is newer`);
    }

    {
      const home = fresh('agy-mix-tie');
      await plugin.install(opts(home, srcA, builds.tieA));
      const placed = state(home);
      const turns = await rounds(home, [srcB, builds.tieB], [srcA, builds.tieA]);
      eq([turns.replaced, turns.said, state(home).ino === placed.ino, state(home).digest === plugin.sourceDigest(srcA)], [0, ['same', 'tied'], true, true],
        'two builds that cannot be put in order leave the copy in place while the process that put it there runs');
      /* The process that put it there has ended. */
      const gone = cp.spawnSync(process.execPath, ['-e', ''], { stdio: 'ignore' }).pid;
      const markerFile = path.join(plugin.pluginDir(home), plugin.MARKER);
      const m = json(markerFile);
      fs.writeFileSync(markerFile, `${JSON.stringify({ ...m, build: { ...m.build, pid: gone, start: '' } })}\n`);
      const r = await plugin.install(opts(home, srcB, builds.tieB));
      const after = await rounds(home, [srcA, builds.tieA], [srcB, builds.tieB]);
      eq([r.changed, state(home).digest === plugin.sourceDigest(srcB), after.replaced], [true, true, 0],
        'once that process has ended the other build replaces the copy, and the two take no more turns');
    }

    {
      const home = fresh('agy-mix-folder');
      await plugin.install(opts(home, srcA, builds.tieA));
      const r = await plugin.install(opts(home, srcB, { ...builds.tieB, root: roots.a }));
      eq([r.changed, state(home).digest === plugin.sourceDigest(srcB)], [true, true],
        'a build run from the folder the copy was put from replaces it: the folder holds one build at a time');
    }

    {
      const home = fresh('agy-mix-unmarked');
      await plugin.install(opts(home, srcB, builds.newer));
      const markerFile = path.join(plugin.pluginDir(home), plugin.MARKER);
      const m = json(markerFile);
      delete m.build;
      fs.writeFileSync(markerFile, `${JSON.stringify(m)}\n`);
      const r = await plugin.install(opts(home, srcA, builds.older));
      eq([r.changed, state(home).digest === plugin.sourceDigest(srcA), state(home).by], [true, true, builds.older.id],
        'a copy whose marker names no build, as the builds before that record wrote it, is replaced');
    }

    {
      const home = fresh('agy-mix-load');
      await plugin.install(opts(home, srcB, builds.newer));
      const placed = state(home);
      const r = await plugin.install({ ...opts(home, srcA, builds.older), load: false });
      eq([!!r.newer, state(home).ino === placed.ino, json(path.join(plugin.pluginDir(home), 'plugin.json')).disabled, plugin.status({ home }).loaded], [true, true, true, false],
        'an older build told to turn the plugin off turns off the newer build\'s copy in its place, and leaves its files');
    }
  }
};
