// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Several machines staging the work plan plugin into one home folder, as machines sharing a home on NFS do: each is
 * played here by a pid domain of its own (AGENT_WORK_PLAN_PID_DOMAIN). The copy's hooks name only Agent Tower's Node
 * launcher, which each machine runs with its own Node, so they stage the same copy, and the Python files an earlier
 * copy left in it do not count as a change of it. run-python.sh, which the copies of the other agents' plugins still
 * carry, starts the Python of the machine it runs on from the machines' files in the folder it is given.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cw = require('../../src/claude-workplan');
const pythons = require('../../src/claude-workplan/pythons');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-shared-')));
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
const ID_A = 'a'.repeat(32), ID_B = 'b'.repeat(32), ID_D = 'd'.repeat(32);
/* Two machines, a container on the first (its machine id, another pid namespace), and one that never staged. */
const A = `linux:${ID_A}:pid:[4026531836]`, B = `linux:${ID_B}:pid:[4026531836]`, C = `linux:${ID_A}:pid:[4026532901]`, D = `linux:${ID_D}:pid:[4026531836]`;
const PY3 = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.12' };
const hooksDir = (home) => path.join(cw.marketDir(home), cw.PLUGIN, 'hooks');
const RUN_PYTHON = path.join(__dirname, '..', '..', 'src', 'claude-workplan', 'run-python.sh');
/* stage() as machine `domain` sees it. */
function stageAs(domain, home) {
  const was = process.env[pythons.DOMAIN_ENV];
  process.env[pythons.DOMAIN_ENV] = domain;
  try { return cw.stage({ home, platform: 'linux', configs: [] }); } finally { if (was === undefined) delete process.env[pythons.DOMAIN_ENV]; else process.env[pythons.DOMAIN_ENV] = was; }
}
const commands = (home) => Object.values(JSON.parse(read(path.join(hooksDir(home), 'hooks.json'))).hooks).flat().flatMap((g) => g.hooks).map((h) => h.command);

test('machines sharing the home folder stage one copy, whose hooks name only the launcher in it', () => {
  const home = tmp();
  assert.equal(stageAs(A, home).changed, true);
  const digest = cw.digest(cw.marketDir(home));
  assert.deepEqual([stageAs(B, home), stageAs(C, home), stageAs(A, home)].map((r) => r.changed), [false, false, false], 'no machine stages it again');
  assert.equal(cw.digest(cw.marketDir(home)), digest);
  const launcher = cw.launcherFor({ home, platform: 'linux' });
  assert.ok(commands(home).length > 5 && commands(home).every((c) => c.startsWith(`${launcher} "\${CLAUDE_PLUGIN_ROOT}/hooks/`)), 'every hook starts the launcher in the shared folder');
  assert.ok(!fs.existsSync(path.join(hooksDir(home), pythons.DIR)), 'no machine writes a Python of its own into the copy');
});

test('the Python files an earlier copy left in the copy do not count as a change of it', () => {
  const home = tmp();
  stageAs(A, home);
  const mine = (dir) => cw.digest(dir, { leftovers: true });
  const digest = mine(cw.marketDir(home));
  const counted = cw.digest(cw.marketDir(home));
  fs.writeFileSync(path.join(hooksDir(home), 'inject-work-plan.py'), 'print(1)\n');
  fs.writeFileSync(path.join(hooksDir(home), 'run-python.sh'), '#!/bin/sh\n');
  fs.writeFileSync(path.join(hooksDir(home), 'launcher.json'), '{"row": ["py", "-3"]}\n');
  pythons.writeRecord(hooksDir(home), pythons.nameOf(B), PY3);
  fs.mkdirSync(path.join(hooksDir(home), '__pycache__'), { recursive: true });
  fs.writeFileSync(path.join(hooksDir(home), '__pycache__', 'plan_common.cpython-312.pyc'), 'x');
  fs.writeFileSync(path.join(cw.marketDir(home), cw.PLUGIN, 'vendor', 'skillfind', 'skillfind', 'cli.py'), 'print(2)\n');
  assert.equal(mine(cw.marketDir(home)), digest);
  assert.notEqual(cw.digest(cw.marketDir(home)), counted, 'without leftovers, as for the OpenCode plugin\'s copy, a .py file counts');
  fs.appendFileSync(path.join(hooksDir(home), 'plan_path.js'), '\n// edited\n');
  assert.notEqual(mine(cw.marketDir(home)), digest, 'a change of one of its own files counts');
});

test('the machines\' Python files and run-python.sh agree on each machine\'s name', () => {
  const names = ['linux:0123456789abcdef0123456789abcdef:pid:[4026531836]', 'linux-host:build-7.example:pid:[4026532001]', 'darwin:macbook.local', 'odd domain:/x'];
  assert.deepEqual(names.map(pythons.nameOf), ['linux-0123456789abcdef0123456789abcdef-4026531836', 'linux-host-build-7.example-4026532001', 'darwin-macbook.local', 'odd_domain-_x']);
  assert.equal(pythons.machineName({ AGENT_WORK_PLAN_PID_DOMAIN: names[1] }), 'linux-host-build-7.example-4026532001');
});

/* A hooks folder with run-python.sh and the machines' files: machine A has python3, B a Python of its own, C none,
   and one machine names a Python that is not there. */
function pythonsFolder(bPython) {
  const dir = tmp();
  fs.copyFileSync(RUN_PYTHON, path.join(dir, 'run-python.sh'));
  pythons.writeRecord(dir, pythons.nameOf(A), PY3);
  pythons.writeRecord(dir, pythons.nameOf(B), { launcher: ['python'], executable: bPython, version: '3.11' });
  pythons.writeRecord(dir, pythons.nameOf(C), null);
  fs.writeFileSync(path.join(dir, pythons.DIR, pythons.nameOf('linux:' + 'e'.repeat(32) + ':pid:[1]')), '/no/such/python\npython\n');
  return dir;
}

test('run-python.sh starts the Python of the machine it runs on', { skip: process.platform === 'win32' && 'needs /bin/sh' }, () => {
  const bin = tmp(), elsewhere = tmp();
  const fake = (file, said) => { fs.writeFileSync(file, `#!/bin/sh\necho "${said}: $*"\n`); fs.chmodSync(file, 0o755); return file; };
  fake(path.join(bin, 'python3'), 'python3 on PATH');
  const dir = pythonsFolder(fake(path.join(elsewhere, 'python-b'), 'the Python of machine B'));
  const run = (domain) => {
    const r = cp.spawnSync('/bin/sh', [path.join(dir, 'run-python.sh'), path.join(dir, 'inject-work-plan.py'), '/data'],
      { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, AGENT_WORK_PLAN_PID_DOMAIN: domain } });
    return [r.status, r.stdout.trim(), r.stderr.trim()];
  };
  const script = `${path.join(dir, 'inject-work-plan.py')} /data`;
  assert.deepEqual(run(A), [0, `python3 on PATH: ${script}`, '']);
  assert.deepEqual(run(B), [0, `the Python of machine B: ${script}`, '']);
  assert.deepEqual(run(C), [0, '', ''], 'a machine with no Python runs nothing and says nothing');
  assert.deepEqual(run(D), [0, `python3 on PATH: ${script}`, ''], 'a machine with no file runs python3');
  assert.deepEqual(run('linux:' + 'e'.repeat(32) + ':pid:[1]'), [0, `python3 on PATH: ${script}`, ''], 'a recorded Python that is not there falls back to python3');
});

test('run-python.sh names this machine as pythons.js does when nothing overrides the pid domain', { skip: process.platform === 'win32' && 'needs /bin/sh' }, () => {
  const dir = tmp(), bin = tmp();
  fs.writeFileSync(path.join(bin, 'here-python'), '#!/bin/sh\necho "found by name"\n');
  fs.chmodSync(path.join(bin, 'here-python'), 0o755);
  const env = { ...process.env };
  delete env[pythons.DOMAIN_ENV];
  fs.copyFileSync(RUN_PYTHON, path.join(dir, 'run-python.sh'));
  pythons.writeRecord(dir, pythons.machineName(env), { launcher: ['python'], executable: path.join(bin, 'here-python'), version: '3.11' });
  const r = cp.spawnSync('/bin/sh', [path.join(dir, 'run-python.sh'), 'x.py'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
  assert.deepEqual([r.status, r.stdout.trim()], [0, 'found by name']);
});
