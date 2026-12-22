// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Installing the work plan plugin into Antigravity (src/engines/antigravity/plugin.js): the whole plugin goes into
 * <Antigravity's folder>/config/plugins/agent-work-plan, put in place by two renames, with a marker file that says it is
 * Agent Tower's; a folder of that name without the marker is someone else's and is left alone. Its hooks and its MCP
 * server run the plugin's Node scripts with Agent Tower's Node launcher, and no registration names a .py. A copy fitted
 * to Python, as 2.0.0 installed it, is replaced at once, keeping the .py files it alone has while an agy process that
 * ran before may still run them, and those go two installs after the last such process has ended. Turning it off writes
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
  /* The launcher's path, as src/node-launcher.js gives it, and agy's processes as agy-processes.js lists them. */
  const L = '/home/u/.agent-tower/bin/run-node';
  const NO_AGY = Object.freeze({ list: () => [], running: () => false });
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
    const before = plugin.status({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    const r = await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    const dir = plugin.pluginDir(home);
    const leftovers = fs.readdirSync(path.dirname(dir)).filter((n) => n !== 'agent-work-plan');
    const marker = json(path.join(dir, plugin.MARKER));
    const m = json(path.join(dir, 'plugin.json'));
    const mcp = json(path.join(dir, 'mcp_config.json'));
    eq([before.installed, r.changed, r.loaded, leftovers, !!marker && marker.by, m && m.name, m && m.disabled, fs.existsSync(path.join(home, 'config', 'config.json'))],
      [false, true, true, [], 'agent-tower', 'agent-work-plan', undefined, false],
      'an install puts the plugin in place with its marker and nothing beside it, starts it enabled, and writes no config.json');
    eq([commandsOf(dir).every(([, c]) => c === `${L} ./hooks/run-event.js`), commandsOf(dir).length, mcp.mcpServers.work_plan.command, mcp.mcpServers.work_plan.args,
      [r.launcher, marker.runtime, marker.fit, marker.legacy], fs.existsSync(path.join(plugin.planDir(home), 'pythons')),
      ['run-python.sh', 'launcher.json'].filter((f) => fs.existsSync(path.join(dir, 'hooks', f))), fs.existsSync(path.join(dir, 'skills', 'maintain', 'SKILL.md'))],
    [true, 4, L, ['${PLUGIN_ROOT}/hooks/plan-mcp.js'], [L, 'node', L, undefined], false, [], true],
    'on Linux every hook runs its script with the Node launcher, the MCP server is the launcher with plan-mcp.js, and the marker records the launcher');
    eq([read(path.join(dir, 'hooks.json')).includes('.py'), read(path.join(dir, 'mcp_config.json')).includes('.py'),
      read(path.join(plugin.SOURCE, 'hooks.json')).includes('.py'), read(path.join(plugin.SOURCE, 'mcp_config.json')).includes('.py')], [false, false, false, false],
    'no registration names a .py, in the plugin as it ships or in the copy');
    const st = plugin.status({ home, launcher: L });
    eq([st.installed, st.ours, st.current, st.loaded, plugin.status({ home, launcher: '/elsewhere/run-node' }).why], [true, true, true, true, 'launcher differs'],
      'status() then finds this build\'s copy, current and loaded, and says when it was fitted to another launcher');
    const inode = fs.statSync(dir).ino;
    const again = await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    eq([again.changed, fs.statSync(dir).ino === inode], [false, true], 'an install that finds the same copy in place leaves it as it is');

    /* Turned off, it stays off through an install that keeps the load setting, and back on again. */
    const off = plugin.setLoaded({ home, enabled: false });
    const offState = plugin.status({ home });
    await plugin.install({ home, launcher: '/opt/u/.agent-tower/bin/run-node', platform: 'linux', agy: NO_AGY });
    const kept = json(path.join(dir, 'plugin.json')).disabled;
    const on = plugin.setLoaded({ home, enabled: true });
    eq([off, offState.loaded, kept, on, json(path.join(dir, 'plugin.json')).disabled, plugin.status({ home }).loaded],
      [{ enabled: false }, false, true, { enabled: true }, undefined, true],
      'setLoaded(false) writes disabled in its own plugin.json, an install keeps it off, and setLoaded(true) takes it out again');

    /* The user's own choice in config.json wins over the plugin's, and an install leaves config.json as it was. */
    const config = path.join(home, 'config', 'config.json');
    const text = '{\n  "theme": "dark",\n  "plugins": {\n    "agent-work-plan": { "enabled": false },\n    "other": { "enabled": true }\n  }\n}\n';
    fs.writeFileSync(config, text);
    await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY, load: true });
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
    const r = await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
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
    await plugin.install({ home, launcher: L, platform: 'linux', agy: NO_AGY });
    const config = path.join(home, 'config', 'config.json');
    const commented = '{\n  // set by me\n  "plugins": { "agent-work-plan": { "enabled": false } },\n}\n';
    fs.writeFileSync(config, commented);
    const u = plugin.uninstall({ home });
    eq([u.removed, u.config, read(config)], [true, 'unparsed', commented], 'a config.json it cannot parse is left as it was, and the uninstall says so');
    const home2 = fresh('agy-no-entry');
    await plugin.install({ home: home2, launcher: L, platform: 'linux', agy: NO_AGY });
    const plain = '{"plugins":{"other":{"enabled":false}}}';
    fs.writeFileSync(path.join(home2, 'config', 'config.json'), plain);
    eq([plugin.uninstall({ home: home2 }).config, read(path.join(home2, 'config', 'config.json'))], ['none', plain], 'and one without its entry is not written either');
  }

  /* A launcher in a home folder with a space or a quote is one word for sh. */
  {
    const home = fresh('agy-launcher-space');
    const odd = "/home/o'b c/.agent-tower/bin/run-node";
    await plugin.install({ home, launcher: odd, platform: 'linux', agy: NO_AGY });
    const dir = plugin.pluginDir(home);
    eq([commandsOf(dir)[0][1], json(path.join(dir, 'mcp_config.json')).mcpServers.work_plan.command],
      ["'/home/o'\"'\"'b c/.agent-tower/bin/run-node' ./hooks/run-event.js", odd], 'a launcher path that needs quoting is quoted for sh in a hook, and given as it is to the MCP server');
  }

  /* On Windows cmd.exe runs the launcher's .cmd, for the hooks and for the MCP server, which agy starts as a program. */
  {
    const home = fresh('agy-windows');
    const win = 'C:\\Users\\a b\\.agent-tower\\bin\\run-node.cmd';
    await plugin.install({ home, launcher: win, platform: 'win32', agy: NO_AGY });
    const dir = plugin.pluginDir(home);
    const mcp = json(path.join(dir, 'mcp_config.json'));
    eq([commandsOf(dir).map(([, c]) => c), mcp.mcpServers.work_plan.command, mcp.mcpServers.work_plan.args, fs.existsSync(path.join(dir, 'hooks', 'launcher.json'))],
      [Array(4).fill(`cmd.exe /d /c call "${win}" ./hooks/run-event.js`), 'cmd.exe', ['/d', '/c', 'call', win, '${PLUGIN_ROOT}/hooks/plan-mcp.js'], false],
      'on Windows each hook and the MCP server run the launcher through cmd.exe /d /c call, and the copy has no launcher.json');
  }

  /* ── From 2.0.0's copy, fitted to Python ── */
  {
    const domain = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js')).ownDomain();
    /* agy's processes as a test plays them: `now` the ones listed, `alive` whether the recorded ones still run. */
    const agyOf = (state) => ({ list: () => state.now, running: (was) => { state.asked.push(was); return state.alive; } });
    /* A copy as 2.0.0 left it on Linux: its Python scripts, which the plugin no longer carries (the two its hooks and
       its MCP server run, and one no later build had), and Python's own records. */
    const oldCopy = (home) => {
      const dir = plugin.pluginDir(home);
      fs.cpSync(plugin.SOURCE, dir, { recursive: true });
      const hooks = { 'agent-work-plan': { Stop: [{ type: 'command', command: '/bin/sh ./hooks/run-python.sh --pythons ../../../plugins/data/agent-work-plan-agent-tower/pythons ./hooks/run-event.py', timeout: 40 }] } };
      fs.writeFileSync(path.join(dir, 'hooks.json'), `${JSON.stringify(hooks, null, 2)}\n`);
      fs.writeFileSync(path.join(dir, 'mcp_config.json'), `${JSON.stringify({ mcpServers: { work_plan: { command: '/bin/sh', args: ['${PLUGIN_ROOT}/hooks/run-python.sh', '${PLUGIN_ROOT}/hooks/plan-mcp.py'] } } }, null, 2)}\n`);
      for (const f of ['run-python.sh', 'launcher.json', 'run-event.py', 'plan-mcp.py', 'only_in_2_0.py']) fs.writeFileSync(path.join(dir, 'hooks', f), 'old\n');
      fs.mkdirSync(path.join(dir, 'hooks', '__pycache__'), { recursive: true });
      fs.writeFileSync(path.join(dir, plugin.MARKER), `${JSON.stringify({ by: 'agent-tower', version: '2.0.0', digest: 'old', fit: 'run-python.sh' })}\n`);
      fs.mkdirSync(path.join(plugin.planDir(home), 'pythons'), { recursive: true });
      fs.writeFileSync(path.join(plugin.planDir(home), 'pythons', 'm1'), 'python3\n');
      return dir;
    };
    const markerIn = (dir) => json(path.join(dir, plugin.MARKER)) || {};
    const has = (dir, f) => fs.existsSync(path.join(dir, 'hooks', f));

    const home = fresh('agy-from-python');
    const dir = oldCopy(home);
    const agy = { now: [{ pid: 4242, start: '77' }], alive: true, asked: [] };
    const up = await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    const m = markerIn(dir);
    eq([up.changed, up.fromPython, up.legacy, commandsOf(dir).map(([, c]) => c), json(path.join(dir, 'mcp_config.json')).mcpServers.work_plan,
      ['run-python.sh', 'launcher.json', 'only_in_2_0.py', 'run-event.py', 'run-event.js'].map((f) => has(dir, f)),
      [m.runtime, m.fit, m.legacy && m.legacy.agy, m.legacy && m.legacy.domain === domain, m.legacy && m.legacy.none, m.legacy && m.legacy.since > 0], agy.asked.length],
    [true, true, 'kept', Array(4).fill(`${L} ./hooks/run-event.js`), { command: L, args: ['${PLUGIN_ROOT}/hooks/plan-mcp.js'] },
      [false, false, true, true, true], ['node', L, [{ pid: 4242, start: '77' }], true, 0, true], 0],
    'from 2.0.0 the hooks and the MCP server move to Node at once and launcher.json and run-python.sh go; the .py files that copy had stay, '
    + 'and the marker records the agy processes running then; this install does not yet ask whether they run');

    const still = await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    eq([still.changed, still.legacy, has(dir, 'only_in_2_0.py'), markerIn(dir).legacy.none, agy.asked], [false, 'kept', true, 0, [[{ pid: 4242, start: '77' }]]],
      'the next install asks about the agy processes recorded, finds one still running, and keeps the .py files');

    agy.alive = false;
    const first = await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    eq([first.legacy, has(dir, 'only_in_2_0.py'), markerIn(dir).legacy.none], ['kept', true, 1],
      'the first install that finds none of them running notes it and still keeps the .py files');

    agy.alive = true;
    const back = await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    eq([back.legacy, has(dir, 'only_in_2_0.py'), markerIn(dir).legacy.none], ['kept', true, 0], 'one found running again starts the count over');

    agy.alive = false;
    await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    const gone = await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    eq([gone.legacy, has(dir, 'only_in_2_0.py'), has(dir, '__pycache__'), fs.existsSync(path.join(plugin.planDir(home), 'pythons')), 'legacy' in markerIn(dir),
      has(dir, 'run-event.py'), has(dir, 'run-event.js'), plugin.status({ home, launcher: L }).current],
    ['removed', false, false, false, false, false, true, true],
    'the second install in a row to find none removes the .py files the plugin does not carry, which are all of them, the Python cache and records, and the marker\'s note');
    const after = await plugin.install({ home, launcher: L, platform: 'linux', agy: agyOf(agy) });
    eq([after.changed, after.legacy], [false, undefined], 'after that an install has nothing left to ask about');

    /* A copy replaced while the note stands keeps the .py files and the note, and asks as any install does. */
    const home2 = fresh('agy-from-python-restage');
    const dir2 = oldCopy(home2);
    const agy2 = { now: [{ pid: 4343, start: '1' }], alive: true, asked: [] };
    await plugin.install({ home: home2, launcher: L, platform: 'linux', agy: agyOf(agy2) });
    const moved = await plugin.install({ home: home2, launcher: '/moved/.agent-tower/bin/run-node', platform: 'linux', agy: agyOf(agy2) });
    eq([moved.changed, moved.legacy, has(dir2, 'only_in_2_0.py'), markerIn(dir2).legacy.agy, agy2.asked.length], [true, 'kept', true, [{ pid: 4343, start: '1' }], 1],
      'a copy replaced for another launcher while an old agy runs keeps the .py files and the record, and asks about them');

    /* A note written on another machine sharing the home folder: its processes cannot be seen here. */
    const home3 = fresh('agy-from-python-elsewhere');
    const dir3 = oldCopy(home3);
    const agy3 = { now: [], alive: false, asked: [] };
    await plugin.install({ home: home3, launcher: L, platform: 'linux', agy: agyOf(agy3) });
    fs.writeFileSync(path.join(dir3, plugin.MARKER), `${JSON.stringify({ ...markerIn(dir3), legacy: { ...markerIn(dir3).legacy, domain: 'linux:other-machine' } })}\n`);
    for (let i = 0; i < 3; i++) await plugin.install({ home: home3, launcher: L, platform: 'linux', agy: agyOf(agy3) });
    eq([has(dir3, 'only_in_2_0.py'), markerIn(dir3).legacy.none, agy3.asked.length], [true, 0, 0],
      'a note another machine wrote keeps the .py files: that machine\'s agy processes cannot be seen here');

    /* When the agy processes could not be listed at the move, any agy running later counts. */
    const home4 = fresh('agy-from-python-unlisted');
    const dir4 = oldCopy(home4);
    const agy4 = { now: null, alive: false, asked: [] };
    await plugin.install({ home: home4, launcher: L, platform: 'linux', agy: agyOf(agy4) });
    agy4.now = [{ pid: 9, start: '' }];
    await plugin.install({ home: home4, launcher: L, platform: 'linux', agy: agyOf(agy4) });
    const kept4 = [has(dir4, 'only_in_2_0.py'), markerIn(dir4).legacy.none];
    agy4.now = [];
    await plugin.install({ home: home4, launcher: L, platform: 'linux', agy: agyOf(agy4) });
    await plugin.install({ home: home4, launcher: L, platform: 'linux', agy: agyOf(agy4) });
    eq([markerIn(dir4).legacy === undefined, kept4, has(dir4, 'only_in_2_0.py')], [true, [true, 0], false],
      'with no list of the agy processes at the move, an agy running keeps the .py files, and two installs with none running remove them');
  }

  /* agy-processes.js on Linux: its processes by command name and start, from /proc/<pid>/stat. */
  {
    const A = require(path.join(root, 'src', 'engines', 'antigravity', 'agy-processes.js'));
    const proc = tmp('agy-proc');
    const stat = (pid, name, state, start) => {
      fs.mkdirSync(path.join(proc, String(pid)), { recursive: true });
      const f = Array(52).fill('0');
      f[0] = state;
      f[19] = start;
      fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (${name}) ${f.join(' ')}\n`);
    };
    stat(10, 'agy', 'S', '500');
    stat(11, 'node', 'S', '501');
    stat(12, 'agy', 'Z', '502');
    stat(13, 'a (b) agy', 'S', '503');
    fs.mkdirSync(path.join(proc, 'self'), { recursive: true });
    const listed = A.list({ platform: 'linux', proc });
    eq([listed, A.running([{ pid: 10, start: '500' }], { platform: 'linux', proc }), A.running([{ pid: 10, start: '499' }], { platform: 'linux', proc }),
      A.running([{ pid: 12, start: '502' }], { platform: 'linux', proc }), A.running([{ pid: 99, start: '1' }], { platform: 'linux', proc }), A.running([], { platform: 'linux', proc })],
    [[{ pid: 10, start: '500' }], true, false, false, false, false],
    'on Linux the agy processes are those named agy and not ended, and a recorded one runs while its pid has the same start');
    const csv = '"agy.exe","4242","Console","1","12,000 K"\r\n"agy.exe","77","Console","1","9,000 K"\r\n';
    eq([A.list({ platform: 'win32', run: () => csv }), A.list({ platform: 'win32', run: () => 'INFO: No tasks are running which match the specified criteria.\r\n' }),
      A.list({ platform: 'win32', run: () => { throw new Error('no tasklist'); } }), A.running([{ pid: 77, start: '' }], { platform: 'win32', run: () => csv }),
      A.running([{ pid: 78, start: '' }], { platform: 'win32', run: () => csv })],
    [[{ pid: 4242, start: '' }, { pid: 77, start: '' }], [], null, true, false],
    'on Windows tasklist lists agy.exe, and a recorded pid runs while an agy.exe has it');
  }

  /* ── Two builds that carry different plugins, taking turns ── */
  {
    /* A copy of the plugin's source with `mark` added to one of its scripts, so that its digest is another. */
    const sourceWith = (name, mark) => {
      const d = path.join(tmp(name), plugin.PLUGIN);
      fs.cpSync(plugin.SOURCE, d, { recursive: true, filter: (f) => !f.includes(`${path.sep}__pycache__`) });
      if (mark) fs.appendFileSync(path.join(d, 'hooks', 'run-event.js'), `\n// ${mark}\n`);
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
    const opts = (home, source, build) => ({ home, source, build, launcher: L, platform: 'linux', agy: NO_AGY });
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
