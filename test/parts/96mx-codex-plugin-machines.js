// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Several machines installing the work plan plugin into one CODEX_HOME, as machines sharing a home folder on NFS do
 * (src/engines/codex/plugin.js). Each is played by an engine whose channel names a pid domain of its own
 * (AGENT_WORK_PLAN_PID_DOMAIN, which the hooks Codex starts read too), all against the stand-in app-server and one home
 * folder, with what a window does on each pass: the plugin's status, and an install when Codex's copy is not current.
 * They hold one copy whatever Python each found, or none, and do not take turns staging it: every hook and the MCP
 * server start the Node launcher in the shared Agent Tower folder, which runs the script with the Node recorded for the
 * machine it runs on. Each still keeps its Python in a file of its own in the plugin's data directory, which an earlier
 * copy's run-python.sh reads, and which the scripts' Python form names in the commands they show.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const ID_A = 'a'.repeat(32), ID_B = 'b'.repeat(32), ID_D = 'd'.repeat(32), ID_E = 'e'.repeat(32);
/* Two machines, a container on the first (its machine id, another pid namespace), and one that never staged. */
const A = `linux:${ID_A}:pid:[4026531836]`, B = `linux:${ID_B}:pid:[4026531836]`, C = `linux:${ID_A}:pid:[4026532901]`, D = `linux:${ID_D}:pid:[4026531836]`;
const PY3 = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.12' };
/* How each hook command of an earlier build's copy for every machine started. */
const RUN_HOOK = '/bin/sh "${PLUGIN_ROOT}/hooks/run-python.sh" --pythons "${PLUGIN_DATA}/pythons" ';
const ONLY_PYTHON = { launcher: ['python'], executable: '/opt/py/bin/python', version: '3.11' };

module.exports = async ({ eq, bad, note, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const plugin = require(path.join(dir, 'plugin.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const nodeLauncher = require(path.join(root, 'src', 'node-launcher.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'plugin.js');
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
  const engines = [];
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  /* One home folder shared by the machines: CODEX_HOME and the Agent Tower folder in it. */
  const shared = (label) => {
    const h = tmp(`codex-machines-${label}`);
    return { codexHome: path.join(h, '.codex'), aph: path.join(h, '.agent-tower'), log: path.join(h, 'requests.jsonl') };
  };
  /* The engine of one machine of `home`, on `platform`. */
  const machine = (home, domain, platform = 'linux') => {
    const e = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer],
      env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: home.codexHome, FAKE_CODEX_LOG: home.log, [pythons.DOMAIN_ENV]: domain } }],
    env: process.env, agentTowerHome: home.aph, storageDir: tmp('codex-machines-storage'), platform });
    engines.push(e);
    return e;
  };
  /* What a window does on a pass (chat/src/host/codex-work-plan.js keep): the status, then an install when the copy is
     not current. Resolves to 'installed', or the status's `record`. */
  const pass = async (e, python) => {
    const st = await e.pluginStatus({ python });
    if (st.installed.current) return st.installed.record || 'current';
    await e.installPlugin({ python, load: 'keep' });
    return 'installed';
  };
  const installs = (home) => readJsonLines(home.log).filter((r) => r.method === 'plugin/install').length;
  const copyOf = (home) => path.join(names.cacheDir(home.codexHome), plugin.pluginVersion());
  /* Every file of Codex's copy with its content, the digest file left out. */
  const files = (folder) => {
    const out = [];
    const walk = (d, rel) => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? `${rel}/${x.name}` : x.name; if (x.isDirectory()) walk(path.join(d, x.name), r); else out.push(`${r}\0${fs.readFileSync(path.join(d, x.name), 'utf8')}`); } };
    walk(folder, '');
    return out.sort();
  };
  const recordOf = (home, domain) => read(path.join(names.planDir(home.codexHome), pythons.DIR, pythons.nameOf(domain)));
  const hookCount = (home) => Object.values(JSON.parse(read(path.join(copyOf(home), 'hooks', 'hooks.json'))).hooks).flat().flatMap((g) => g.hooks).length;

  try {
    await section('machines with different Pythons, or none', async () => {
      const home = shared('three');
      const [a, b, c] = [A, B, C].map((d) => machine(home, d));
      const first = await pass(a, PY3);
      await a.trustPluginHooks({ shown: (await a.pluginHooks()).review });
      const copy = JSON.stringify(files(copyOf(home)));
      const later = [await pass(b, ONLY_PYTHON), await pass(c, null)];
      const rounds = [];
      for (let i = 0; i < 2; i++) rounds.push(await pass(a, PY3), await pass(b, ONLY_PYTHON), await pass(c, null));
      eq([first, later, rounds, installs(home)], ['installed', ['written', 'written'], ['same', 'same', 'same', 'same', 'same', 'same'], 1],
        'a machine with only `python` and one with no Python find the copy another machine installed current, write their own file, and stage nothing');
      eq([JSON.stringify(files(copyOf(home))) === copy, hookCount(home) > 5, (await b.pluginHooks()).review.length, (await c.pluginHooks()).review.length],
        [true, true, 0, 0],
        'Codex\'s copy is byte for byte the one the first machine installed, keeps its hooks, and the trust given on the first machine still holds on the others');
      eq([recordOf(home, A), recordOf(home, B), recordOf(home, C)], ['python3\npython3\n', '/opt/py/bin/python\npython\n', ''],
        'each machine keeps its own Python in the plugin\'s data directory, and the container on the first machine is a machine of its own');
      const inCopy = files(copyOf(home)).map((f) => f.split('\0')[0]);
      const commands = Object.values(JSON.parse(read(path.join(copyOf(home), 'hooks', 'hooks.json'))).hooks).flat().flatMap((g) => g.hooks).map((h) => h.command);
      const word = plugin.programWord(plugin.launcherFor({ agentTowerHome: home.aph, platform: 'linux' }), 'linux');
      eq([inCopy.filter((f) => f.startsWith('hooks/pythons') || f === 'hooks/launcher.json'), commands.length > 5 && commands.every((x) => x.startsWith(`${word} "\${PLUGIN_ROOT}/hooks/`))],
        [[], true],
      'no machine\'s Python is written into Codex\'s copy, whose every file Codex hashes for the trust in its hooks: every hook starts the launcher in the shared Agent Tower folder');

      /* A machine's file no machine rewrote for a month goes; one in use is marked as rewritten on a pass once it is an
         hour old. */
      const old = new Date(Date.now() - pythons.RECORD_TTL_MS - 60000);
      const bFile = path.join(names.planDir(home.codexHome), pythons.DIR, pythons.nameOf(B));
      const aFile = path.join(names.planDir(home.codexHome), pythons.DIR, pythons.nameOf(A));
      fs.utimesSync(bFile, old, old);
      fs.utimesSync(aFile, old, old);
      await pass(a, PY3);
      eq([recordOf(home, A), recordOf(home, B), Date.now() - fs.statSync(aFile).mtimeMs < 60000], ['python3\npython3\n', null, true],
        'a pass marks this machine\'s file as rewritten and drops another machine\'s that no machine rewrote for a month');
    });

    await section('a machine with no Python', async () => {
      const home = shared('none');
      const [a, c] = [A, C].map((d) => machine(home, d));
      const alone = await pass(c, null);
      const count = hookCount(home);
      const then = await pass(a, PY3);
      const again = await pass(c, null);
      eq([alone, count > 5, then, again, hookCount(home) === count, fs.existsSync(path.join(copyOf(home), 'skills', 'maintain', 'SKILL.md')), installs(home)],
        ['installed', true, 'written', 'same', true, true, 1],
        'alone with no Python a machine installs the copy with its hooks and skills, and another machine with a Python finds it current');
    });

    await section('an earlier copy that started Python', async () => {
      /* The copy an earlier build staged on Linux: every hook through run-python.sh, trusted by the user. */
      const home = shared('upgrade');
      const earlier = machine(home, B);
      await earlier.installPlugin({ python: ONLY_PYTHON, load: 'keep' });
      const hooksFile = path.join(copyOf(home), 'hooks', 'hooks.json');
      const node = JSON.parse(read(hooksFile));
      for (const groups of Object.values(node.hooks)) for (const g of groups) for (const h of g.hooks) h.command = h.command.replace(/^.* "\$\{PLUGIN_ROOT\}\/hooks\/([^"]+)\.js"/, `${RUN_HOOK}"\${PLUGIN_ROOT}/hooks/$1.py"`);
      fs.writeFileSync(hooksFile, JSON.stringify(node, null, 2));
      const fitFile = path.join(copyOf(home), plugin.DIGEST_FILE);
      fs.writeFileSync(fitFile, `${read(fitFile).split('\n')[0]}\nrun-python.sh\n`);
      await earlier.trustPluginHooks({ shown: (await earlier.pluginHooks()).review });
      const before = JSON.parse(read(hooksFile)).hooks.Stop[0].hooks[0].command;
      const [a, b] = [A, B].map((d) => machine(home, d));
      const st = await b.pluginStatus({ python: ONLY_PYTHON });
      const upgraded = await pass(b, ONLY_PYTHON);
      const after = JSON.parse(read(hooksFile)).hooks.Stop[0].hooks[0].command;
      const modified = (await b.pluginHooks()).review.map((h) => h.trustStatus);
      await b.trustPluginHooks({ shown: (await b.pluginHooks()).review });
      const fromA = await pass(a, PY3);
      const word = plugin.programWord(plugin.launcherFor({ agentTowerHome: home.aph, platform: 'linux' }), 'linux');
      eq([before.startsWith(RUN_HOOK), st.installed.why, upgraded, after.startsWith(`${word} "\${PLUGIN_ROOT}/hooks/`) && after.endsWith('.js" "${PLUGIN_DATA}"'),
        [...new Set(modified)], fromA, (await a.pluginHooks()).review.length, installs(home)],
      [true, 'launcher differs', 'installed', true, ['modified'], 'written', 0, 2],
      'a copy whose hooks start Python is replaced whole by the copy that starts the launcher; its hooks are trusted once more, and another machine then leaves it and its trust as they are');
    });

    if (process.platform === 'win32') note('the sh launcher in Codex\'s copy was not run: it needs /bin/sh');
    else {
      await section('the launcher in Codex\'s copy', async () => {
        const home = shared('run');
        await pass(machine(home, A), PY3);
        await pass(machine(home, B), { launcher: ['python'], executable: '/opt/py/bin/python', version: '3.11' });
        await pass(machine(home, C), null);
        const homeFolder = path.dirname(home.aph);
        /* The launcher each window writes at its start, with the Node of machine A on record, and machine B's a program
           of its own that says which it is. */
        const fakeNode = path.join(tmp('codex-machines-node-b'), 'node-b');
        fs.writeFileSync(fakeNode, '#!/bin/sh\necho "the Node of machine B: $*"\n');
        fs.chmodSync(fakeNode, 0o755);
        nodeLauncher.write({ home: homeFolder, platform: 'linux', execPath: process.execPath, electron: false, machine: nodeLauncher.nameOf(A) });
        nodeLauncher.write({ home: homeFolder, platform: 'linux', execPath: fakeNode, electron: false, machine: nodeLauncher.nameOf(B) });
        const root = copyOf(home), data = names.planDir(home.codexHome);
        /* A script that says what it was started with, in place of the copy's own in this CODEX_HOME of the check's. */
        const who = 'process.stdout.write(JSON.stringify({ args: process.argv.slice(2) }));\n';
        fs.writeFileSync(path.join(root, 'hooks', 'inject-work-plan.js'), who);
        fs.writeFileSync(path.join(root, 'hooks', 'plan-mcp.js'), who);
        const hook = JSON.parse(read(path.join(root, 'hooks', 'hooks.json'))).hooks.UserPromptSubmit[0].hooks[0].command;
        const bin = path.dirname(process.execPath);
        /* A hook command as Codex runs it: a shell line with the plugin's folder and data directory in place. */
        const runHook = (domain) => {
          const line = hook.split('${PLUGIN_ROOT}').join(root).split('${PLUGIN_DATA}').join(data);
          const r = cp.spawnSync('/bin/sh', ['-c', line], { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, HOME: homeFolder, [pythons.DOMAIN_ENV]: domain } });
          return [r.status, r.stdout.trim(), r.stderr.trim()];
        };
        const script = `${root}/hooks/inject-work-plan.js`;
        eq([runHook(A), runHook(B), runHook(D)],
          [[0, JSON.stringify({ args: [data] }), ''], [0, `the Node of machine B: ${script} ${data}`, ''], [0, JSON.stringify({ args: [data] }), '']],
          'a hook starts the Node recorded for the machine it runs on, and on one with none on record the Node it finds');
        /* The MCP server as Codex starts it: the program and its arguments, in the plugin's folder. */
        const mcp = JSON.parse(read(path.join(root, '.mcp.json'))).mcpServers.work_plan;
        const runMcp = (domain) => {
          const r = cp.spawnSync(mcp.command, mcp.args, { cwd: path.resolve(root, mcp.cwd || '.'), encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, HOME: homeFolder, [pythons.DOMAIN_ENV]: domain } });
          return [r.status, r.stdout.trim()];
        };
        eq([runMcp(A), runMcp(B)], [[0, JSON.stringify({ args: [] })], [0, 'the Node of machine B: ./hooks/plan-mcp.js']],
          'the MCP server starts the same way, the launcher as its program and its script found from the plugin\'s folder, where Codex starts it');

        const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
        if (!python) { note('the scripts\' launcher was not read: no Python 3.7 or later here'); return; }
        /* The scripts' Python form as this extension carries it: Codex's copy holds Python files only where the copy it
           replaced had them (plugin-python.js carry), and this one replaced none. */
        const pyHooks = path.join(plugin.SOURCE, names.PLUGIN, 'hooks');
        const launcherOn = (domain) => {
          const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(pyHooks)})\nimport plan_common\nprint(json.dumps(plan_common.launcher()))`, data],
            { encoding: 'utf8', env: { ...process.env, [pythons.DOMAIN_ENV]: domain, PYTHONDONTWRITEBYTECODE: '1', CODEX_HOME: home.codexHome } });
          try { return JSON.parse(r.stdout); } catch (_) { return r.stderr.slice(-400); }
        };
        eq([launcherOn(A), launcherOn(B), launcherOn(C), launcherOn(D)], [['python3'], ['python'], ['python3'], ['python3']],
          'the scripts name the Python of the machine they run on in the commands they show, read from the data directory');
      });
    }
  } finally {
    await Promise.all(engines.map((e) => e.dispose().catch(() => {})));
  }
};
