// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Several machines installing the work plan plugin into one CODEX_HOME, as machines sharing a home folder on NFS do
 * (src/engines/codex/plugin.js). Each is played by an engine whose channel names a pid domain of its own
 * (AGENT_WORK_PLAN_PID_DOMAIN, which the hooks Codex starts read too), all against the stand-in app-server and one home
 * folder, with what a window does on each pass: the plugin's status, and an install when Codex's copy is not current.
 * On Linux and macOS they hold one copy whatever Python each found, and do not take turns staging it; each keeps its
 * Python in a file of its own in the plugin's data directory, which run-python.sh reads on the machine it runs on and
 * the scripts name in the commands they show.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const ID_A = 'a'.repeat(32), ID_B = 'b'.repeat(32), ID_D = 'd'.repeat(32), ID_E = 'e'.repeat(32);
/* Two machines, a container on the first (its machine id, another pid namespace), and one that never staged. */
const A = `linux:${ID_A}:pid:[4026531836]`, B = `linux:${ID_B}:pid:[4026531836]`, C = `linux:${ID_A}:pid:[4026532901]`, D = `linux:${ID_D}:pid:[4026531836]`;
const PY3 = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.12' };
/* How each hook command of the copy for every machine starts. */
const RUN_HOOK = '/bin/sh "${PLUGIN_ROOT}/hooks/run-python.sh" --pythons "${PLUGIN_DATA}/pythons" ';
const ONLY_PYTHON = { launcher: ['python'], executable: '/opt/py/bin/python', version: '3.11' };

module.exports = async ({ eq, bad, note, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const plugin = require(path.join(dir, 'plugin.js'));
  const names = require(path.join(dir, 'plugin-names.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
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
      eq([inCopy.filter((f) => f.startsWith('hooks/pythons') || f === 'hooks/launcher.json'), inCopy.includes('hooks/run-python.sh'),
        commands.length > 5 && commands.every((x) => x.startsWith(RUN_HOOK))], [[], true, true],
      'no machine\'s Python is written into Codex\'s copy, whose every file Codex hashes for the trust in its hooks: every hook starts run-python.sh');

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
      const stripped = hookCount(home);
      const then = await pass(a, PY3);
      const back = hookCount(home);
      const again = await pass(c, null);
      eq([alone, stripped, then, back > 5, again, hookCount(home) === back, fs.existsSync(path.join(copyOf(home), 'skills', 'maintain', 'SKILL.md')), installs(home)],
        ['installed', 0, 'installed', true, 'same', true, true, 2],
        'alone with no Python a machine strips the copy; once another machine has one the copy keeps its hooks and skills, and the first machine leaves them so');
    });

    await section('an earlier copy fitted to one machine\'s Python', async () => {
      /* The copy an earlier build staged on Linux is the one this build stages on Windows: hooks naming the Python found
         there, and its launcher.json. */
      const home = shared('upgrade');
      const earlier = machine(home, B, 'win32');
      await earlier.installPlugin({ python: ONLY_PYTHON, load: 'keep' });
      const before = JSON.parse(read(path.join(copyOf(home), 'hooks', 'hooks.json'))).hooks.Stop[0].hooks[0].command;
      const hadLauncher = fs.existsSync(path.join(copyOf(home), 'hooks', 'launcher.json'));
      await earlier.trustPluginHooks({ shown: (await earlier.pluginHooks()).review });
      const [a, b] = [A, B].map((d) => machine(home, d));
      const st = await b.pluginStatus({ python: ONLY_PYTHON });
      const upgraded = await pass(b, ONLY_PYTHON);
      const after = JSON.parse(read(path.join(copyOf(home), 'hooks', 'hooks.json'))).hooks.Stop[0].hooks[0].command;
      const modified = (await b.pluginHooks()).review.map((h) => h.trustStatus);
      await b.trustPluginHooks({ shown: (await b.pluginHooks()).review });
      const fromA = await pass(a, PY3);
      eq([/^python "/.test(before), hadLauncher, st.installed.why, upgraded, after.startsWith(RUN_HOOK),
        fs.existsSync(path.join(copyOf(home), 'hooks', 'launcher.json')), [...new Set(modified)], fromA, (await a.pluginHooks()).review.length, installs(home)],
      [true, true, 'python differs', 'installed', true, false, ['modified'], 'written', 0, 2],
      'a copy fitted to one machine\'s Python is replaced whole by the copy for every machine; its hooks are trusted once more, and another machine then leaves it and its trust as they are');
    });

    if (process.platform === 'win32') note('run-python.sh in Codex\'s copy was not run: it needs /bin/sh');
    else {
      await section('run-python.sh in Codex\'s copy', async () => {
        const home = shared('run');
        const bin = tmp('codex-machines-bin'), elsewhere = tmp('codex-machines-elsewhere');
        const fake = (file, said) => { fs.writeFileSync(file, `#!/bin/sh\necho "${said}: $*"\n`); fs.chmodSync(file, 0o755); return file; };
        fake(path.join(bin, 'python3'), 'python3 on PATH');
        const bPython = fake(path.join(elsewhere, 'python-b'), 'the Python of machine B');
        await pass(machine(home, A), PY3);
        await pass(machine(home, B), { launcher: ['python'], executable: bPython, version: '3.11' });
        await pass(machine(home, C), null);
        const E = `linux:${ID_E}:pid:[1]`;
        fs.writeFileSync(path.join(names.planDir(home.codexHome), pythons.DIR, pythons.nameOf(E)), '/no/such/python\npython\n');
        const root = copyOf(home), data = names.planDir(home.codexHome);
        const hook = JSON.parse(read(path.join(root, 'hooks', 'hooks.json'))).hooks.UserPromptSubmit[0].hooks[0].command;
        /* A hook command as Codex runs it: a shell line with the plugin's folder and data directory in place. */
        const runHook = (domain) => {
          const line = hook.split('${PLUGIN_ROOT}').join(root).split('${PLUGIN_DATA}').join(data);
          const r = cp.spawnSync('/bin/sh', ['-c', line], { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, [pythons.DOMAIN_ENV]: domain } });
          return [r.status, r.stdout.trim(), r.stderr.trim()];
        };
        const script = `${root}/hooks/inject-work-plan.py ${data}`;
        eq([runHook(A), runHook(B), runHook(C), runHook(D), runHook(E)],
          [[0, `python3 on PATH: ${script}`, ''], [0, `the Python of machine B: ${script}`, ''], [0, '', ''], [0, `python3 on PATH: ${script}`, ''],
            [0, `python3 on PATH: ${script}`, '']],
          'a hook starts the Python of the machine it runs on: python3 on the first, the second\'s own, nothing and no error on a machine with none, python3 on one that never staged or whose Python is gone');
        /* The MCP server as Codex starts it: the program and its arguments, in the plugin's folder. */
        const mcp = JSON.parse(read(path.join(root, '.mcp.json'))).mcpServers.work_plan;
        const runMcp = (domain) => {
          const r = cp.spawnSync(mcp.command, mcp.args, { cwd: path.resolve(root, mcp.cwd || '.'), encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, [pythons.DOMAIN_ENV]: domain } });
          return [r.status, r.stdout.trim()];
        };
        eq([runMcp(A), runMcp(B), runMcp(C)], [[0, 'python3 on PATH: ./hooks/plan-mcp.py'], [0, 'the Python of machine B: ./hooks/plan-mcp.py'], [0, '']],
          'the MCP server starts the same way, reading the machines\' files from the data directory by its path from the plugin\'s folder');

        const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
        if (!python) { note('the scripts\' launcher was not read: no Python 3.7 or later here'); return; }
        const launcherOn = (domain) => {
          const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(path.join(root, 'hooks'))})\nimport plan_common\nprint(json.dumps(plan_common.launcher()))`, data],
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
