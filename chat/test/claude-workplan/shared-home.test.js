// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Several machines staging the work plan plugin into one home folder, as machines sharing a home on NFS do: each is
 * played here by a pid domain of its own (the `machine` stage() takes, and AGENT_WORK_PLAN_PID_DOMAIN for the hooks).
 * They stage the same copy whatever Python each found, each keeps its Python in a file of its own beside the hooks,
 * run-python.sh starts that one on the machine it runs on, and the scripts name it in the commands they show.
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
const recordOf = (home, domain) => read(path.join(hooksDir(home), pythons.DIR, pythons.nameOf(domain)));
const stageAs = (domain, home, python, more = {}) => cw.stage({ home, python, platform: 'linux', machine: pythons.nameOf(domain), ...more });
const hookCount = (home) => Object.values(JSON.parse(read(path.join(hooksDir(home), 'hooks.json'))).hooks).flat().flatMap((g) => g.hooks).length;

test('machines with different Pythons, or none, stage one copy and do not take turns replacing it', () => {
  const home = tmp();
  const onlyPython = { launcher: ['python'], executable: '/opt/py/bin/python', version: '3.11' };
  assert.deepEqual(stageAs(A, home, PY3), { changed: true });
  const digest = cw.digest(cw.marketDir(home));
  assert.deepEqual(stageAs(B, home, onlyPython), { changed: false }, 'a machine with only `python` leaves the copy as it is');
  assert.deepEqual(stageAs(C, home, null), { changed: false }, 'a machine with no Python leaves it as it is while another machine has one');
  assert.deepEqual([stageAs(A, home, PY3), stageAs(B, home, onlyPython), stageAs(C, home, null)].map((r) => r.changed), [false, false, false]);
  assert.equal(cw.digest(cw.marketDir(home)), digest);
  assert.ok(hookCount(home) > 5, 'the hooks stay');
  assert.deepEqual([recordOf(home, A), recordOf(home, B), recordOf(home, C)], ['python3\npython3\n', '/opt/py/bin/python\npython\n', ''],
    'each machine keeps its own Python, and the container on the first machine is a machine of its own');
  assert.notEqual(pythons.nameOf(A), pythons.nameOf(C));
  assert.ok(!fs.existsSync(path.join(hooksDir(home), 'launcher.json')), 'no machine\'s Python is written into the copy itself');
});

test('a machine with no Python strips the copy only while no other machine has one on record', () => {
  const home = tmp();
  stageAs(C, home, null);
  assert.equal(hookCount(home), 0, 'alone, with no Python: no hooks');
  assert.equal(stageAs(A, home, PY3).changed, true);
  assert.ok(hookCount(home) > 5);
  assert.equal(stageAs(C, home, null).changed, false, 'once another machine has one, the copy keeps its hooks');
  assert.ok(fs.existsSync(path.join(cw.marketDir(home), cw.PLUGIN, 'skills', 'maintain', 'SKILL.md')));
});

test('staging again leaves this machine\'s file as it is while it was marked within the hour, and marks it once it is older', () => {
  const home = tmp();
  stageAs(A, home, PY3);
  const file = path.join(hooksDir(home), pythons.DIR, pythons.nameOf(A));
  const recent = new Date(Date.now() - pythons.MARK_EVERY_MS + 60000);
  fs.utimesSync(file, recent, recent);
  const before = fs.statSync(file).mtimeMs;
  assert.equal(stageAs(A, home, PY3).changed, false);
  assert.equal(fs.statSync(file).mtimeMs, before, 'a pass within the hour of the last mark writes nothing into the copy');
  const old = new Date(Date.now() - pythons.MARK_EVERY_MS - 60000);
  fs.utimesSync(file, old, old);
  assert.equal(stageAs(A, home, PY3).changed, false);
  assert.ok(Date.now() - fs.statSync(file).mtimeMs < 60000, 'a pass once it is an hour old marks it as rewritten');
  assert.equal(recordOf(home, A), 'python3\npython3\n');
});

test('a new copy keeps the other machines\' Python files, and one no machine rewrote for a month goes', () => {
  const home = tmp();
  stageAs(A, home, PY3);
  stageAs(B, home, PY3);
  const from = tmp();
  fs.cpSync(cw.sourceDir(), from, { recursive: true });
  fs.appendFileSync(path.join(from, cw.PLUGIN, 'hooks', 'plan_path.py'), '\n# a newer build\n');
  assert.equal(stageAs(A, home, PY3, { from }).changed, true);
  assert.equal(recordOf(home, B), 'python3\npython3\n', 'carried over to the new copy');
  const old = new Date(Date.now() - pythons.RECORD_TTL_MS - 60000);
  fs.utimesSync(path.join(hooksDir(home), pythons.DIR, pythons.nameOf(B)), old, old);
  stageAs(A, home, PY3, { from });
  assert.deepEqual([recordOf(home, A), recordOf(home, B)], ['python3\npython3\n', null]);
});

test('the machines\' Python files and run-python.sh agree on each machine\'s name', () => {
  const names = ['linux:0123456789abcdef0123456789abcdef:pid:[4026531836]', 'linux-host:build-7.example:pid:[4026532001]', 'darwin:macbook.local', 'odd domain:/x'];
  assert.deepEqual(names.map(pythons.nameOf), ['linux-0123456789abcdef0123456789abcdef-4026531836', 'linux-host-build-7.example-4026532001', 'darwin-macbook.local', 'odd_domain-_x']);
  assert.equal(pythons.machineName({ AGENT_WORK_PLAN_PID_DOMAIN: names[1] }), 'linux-host-build-7.example-4026532001');
});

test('run-python.sh starts the Python of the machine it runs on', { skip: process.platform === 'win32' && 'needs /bin/sh' }, () => {
  const home = tmp(), bin = tmp(), elsewhere = tmp();
  const fake = (file, said) => { fs.writeFileSync(file, `#!/bin/sh\necho "${said}: $*"\n`); fs.chmodSync(file, 0o755); return file; };
  fake(path.join(bin, 'python3'), 'python3 on PATH');
  const bPython = fake(path.join(elsewhere, 'python-b'), 'the Python of machine B');
  stageAs(A, home, PY3);
  stageAs(B, home, { launcher: ['python'], executable: bPython, version: '3.11' });
  stageAs(C, home, null);
  fs.writeFileSync(path.join(hooksDir(home), pythons.DIR, pythons.nameOf('linux:' + 'e'.repeat(32) + ':pid:[1]')), '/no/such/python\npython\n');
  const run = (domain) => {
    const r = cp.spawnSync('/bin/sh', [path.join(hooksDir(home), cw.RUN_PYTHON), path.join(hooksDir(home), 'inject-work-plan.py'), '/data'],
      { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin`, AGENT_WORK_PLAN_PID_DOMAIN: domain } });
    return [r.status, r.stdout.trim(), r.stderr.trim()];
  };
  const script = `${path.join(hooksDir(home), 'inject-work-plan.py')} /data`;
  assert.deepEqual(run(A), [0, `python3 on PATH: ${script}`, '']);
  assert.deepEqual(run(B), [0, `the Python of machine B: ${script}`, '']);
  assert.deepEqual(run(C), [0, '', ''], 'a machine with no Python runs nothing and says nothing');
  assert.deepEqual(run(D), [0, `python3 on PATH: ${script}`, ''], 'a machine that never staged runs python3');
  assert.deepEqual(run('linux:' + 'e'.repeat(32) + ':pid:[1]'), [0, `python3 on PATH: ${script}`, ''], 'a recorded Python that is not there falls back to python3');
});

test('run-python.sh names this machine as pythons.js does when nothing overrides the pid domain', { skip: process.platform === 'win32' && 'needs /bin/sh' }, () => {
  const home = tmp(), bin = tmp();
  fs.writeFileSync(path.join(bin, 'here-python'), '#!/bin/sh\necho "found by name"\n');
  fs.chmodSync(path.join(bin, 'here-python'), 0o755);
  const env = { ...process.env };
  delete env[pythons.DOMAIN_ENV];
  cw.stage({ home, python: { launcher: ['python'], executable: path.join(bin, 'here-python'), version: '3.11' }, platform: 'linux', machine: pythons.machineName(env) });
  const r = cp.spawnSync('/bin/sh', [path.join(hooksDir(home), cw.RUN_PYTHON), 'x.py'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
  assert.deepEqual([r.status, r.stdout.trim()], [0, 'found by name']);
});

test('the scripts name the Python of the machine they run on in the commands they show', (t) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { t.skip('no Python 3.7 or later here'); return; }
  const home = tmp();
  stageAs(A, home, PY3);
  stageAs(B, home, { launcher: ['python'], executable: '/opt/py/bin/python', version: '3.11' });
  stageAs(C, home, null);
  const launcherOn = (domain) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(hooksDir(home))})\nimport plan_common\nprint(json.dumps(plan_common.launcher()))`],
      { encoding: 'utf8', env: { ...process.env, AGENT_WORK_PLAN_PID_DOMAIN: domain, PYTHONDONTWRITEBYTECODE: '1' } });
    try { return JSON.parse(r.stdout); } catch (_) { return r.stderr.slice(-400); }
  };
  assert.deepEqual([launcherOn(A), launcherOn(B), launcherOn(C), launcherOn(D)], [['python3'], ['python'], ['python3'], ['python3']]);
});
