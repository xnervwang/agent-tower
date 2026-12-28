// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const url = require('url');
const workplan = require('../../src/workplan');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'na-workplan-'));
const SID = 'ses_df3c20000ffeFakeSession016';

test('sourceFile is the plugin this repository ships', () => {
  const file = workplan.sourceFile();
  assert.equal(path.basename(path.dirname(file)), 'agent-work-plan');
  const plugin = require(file);
  assert.equal(plugin.id, 'agent-work-plan');
  assert.equal(typeof plugin.setup, 'function');
  assert.equal(typeof plugin.server, 'function');
});

test('pluginDir and scriptsDir sit under the root, by default paths.root()', () => {
  assert.equal(workplan.pluginDir('/r'), path.join('/r', 'opencode-plugin', 'agent-work-plan'));
  assert.equal(workplan.scriptsDir('/r'), path.join('/r', 'opencode-plugin', 'agent-work-plan', 'hooks'));
  const saved = process.env.AGENT_TOWER_CHAT_HOME;
  process.env.AGENT_TOWER_CHAT_HOME = '/somewhere/home';
  try {
    assert.equal(workplan.pluginDir(), path.join('/somewhere/home', 'opencode-plugin', 'agent-work-plan'));
  } finally {
    if (saved === undefined) delete process.env.AGENT_TOWER_CHAT_HOME; else process.env.AGENT_TOWER_CHAT_HOME = saved;
  }
});

test('installPlugin writes the plugin only when its content differs, through a temporary file', () => {
  const root = tmp();
  const source = path.join(tmp(), 'index.js');
  fs.writeFileSync(source, 'module.exports = 1;\n');
  const first = workplan.installPlugin({ root, source });
  assert.equal(first.changed, true);
  assert.equal(first.dir, workplan.pluginDir(root));
  assert.equal(fs.readFileSync(first.file, 'utf8'), 'module.exports = 1;\n');
  const before = fs.statSync(first.file).mtimeMs;
  const again = workplan.installPlugin({ root, source });
  assert.equal(again.changed, false);
  assert.equal(fs.statSync(first.file).mtimeMs, before);
  fs.writeFileSync(source, 'module.exports = 2;\n');
  assert.equal(workplan.installPlugin({ root, source }).changed, true);
  assert.equal(fs.readFileSync(first.file, 'utf8'), 'module.exports = 2;\n');
  assert.deepEqual(fs.readdirSync(first.dir), ['index.js']);
});

test('installPlugin copies the real plugin when no source is given', () => {
  const root = tmp();
  const r = workplan.installPlugin({ root });
  assert.deepEqual(fs.readFileSync(r.file), fs.readFileSync(workplan.sourceFile()));
});

test('installScripts copies the *.js files that differ, not the *.py ones, and keeps files that exist only in the copy', () => {
  const root = tmp();
  const source = tmp();
  fs.writeFileSync(path.join(source, 'plan-row.js'), 'a');
  fs.writeFileSync(path.join(source, 'plan_common.js'), 'b');
  fs.writeFileSync(path.join(source, 'plan-row.py'), 'p');
  fs.writeFileSync(path.join(source, 'notes.txt'), 'c');
  fs.mkdirSync(path.join(source, '__pycache__'));
  const first = workplan.installScripts({ root, source });
  assert.equal(first.dir, workplan.scriptsDir(root));
  assert.deepEqual(first.changed, ['plan-row.js', 'plan_common.js']);
  fs.writeFileSync(path.join(first.dir, 'kept.txt'), 'k');
  assert.deepEqual(workplan.installScripts({ root, source }).changed, []);
  fs.writeFileSync(path.join(source, 'plan-row.js'), 'a2');
  assert.deepEqual(workplan.installScripts({ root, source }).changed, ['plan-row.js']);
  assert.deepEqual(fs.readdirSync(first.dir).sort(), ['kept.txt', 'plan-row.js', 'plan_common.js']);
  assert.equal(fs.readFileSync(path.join(first.dir, 'plan-row.js'), 'utf8'), 'a2');
});

test('installVendor copies vendor/ but its Python: no *.py and no __pycache__', () => {
  const root = tmp();
  const source = tmp();
  fs.mkdirSync(path.join(source, 'skillfind', 'skillfind', '__pycache__'), { recursive: true });
  for (const [rel, text] of [['skillfind/LICENSE.txt', 'L'], ['skillfind/skillfind/core.js', 'j'], ['skillfind/skillfind/core.py', 'p'], ['skillfind/skillfind/__pycache__/core.pyc', 'c']]) {
    fs.writeFileSync(path.join(source, ...rel.split('/')), text);
  }
  assert.deepEqual(workplan.installVendor({ root, source }).changed.sort(), ['skillfind/LICENSE.txt', 'skillfind/skillfind/core.js']);
});

/* ---------- the Python files of an earlier build's copy, kept while an OpenCode may still run them ---------- */

const SHIPPED = path.join(__dirname, '..', '..', 'opencode-plugin');
const NEW = Object.freeze({ version: '1.5.0', installed: 2000, build: 'b-new', root: '/ext/new', machine: 'm1' });
const rel = (...p) => path.join('agent-work-plan', ...p);
/* A copy as a build that ran the scripts on Python left it in `root`: this repository's opencode-plugin/ with every
   *.py, skillfind's Python form under vendor/, a launcher.json and a plugin of its own. Returns its folder. */
function pythonCopy(root) {
  const to = workplan.groupDir(root);
  fs.cpSync(SHIPPED, to, { recursive: true, filter: (p) => path.basename(p) !== '__pycache__' });
  fs.writeFileSync(path.join(to, rel('vendor', 'skillfind', 'skillfind', 'core.py')), '"""skillfind\'s core, as a build that ran Python shipped it."""\n');
  fs.appendFileSync(path.join(to, rel('index.js')), '\n// a build that ran the scripts on Python\n');
  fs.writeFileSync(path.join(to, rel('hooks', 'launcher.json')), '{"row":["python3"]}\n');
  /* The Python form of each script of hooks/, which such a build shipped beside it and this repository no longer has. */
  for (const n of fs.readdirSync(path.join(to, rel('hooks'))).filter((f) => f.endsWith('.js'))) {
    fs.writeFileSync(path.join(to, rel('hooks', `${n.slice(0, -3)}.py`)), `"""${n.slice(0, -3)}, as a build that ran Python shipped it."""\n`);
  }
  return to;
}
/* Every file of the copy in `group`, relative, leaving out the note and the machines' Python records. */
function filesOf(group) {
  const out = [];
  const walk = (r) => {
    for (const e of fs.readdirSync(path.join(group, r), { withFileTypes: true })) {
      const x = path.join(r, e.name);
      if (e.isDirectory()) { if (x !== rel('hooks', 'pythons')) walk(x); } else if (x !== '.staged-by.json') out.push(x);
    }
  };
  walk('');
  return out.sort();
}
const records = (root) => { try { return fs.readdirSync(path.join(root, 'plans')).filter((n) => n.startsWith('python-')).sort(); } catch (_) { return []; } };
const leftAt = (root) => JSON.parse(fs.readFileSync(path.join(root, 'plans', workplan.PYTHON_LEFT), 'utf8')).at;

test('a copy put in place where there was none has no Python file and writes no record', () => {
  const root = tmp();
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, true);
  assert.deepEqual([workplan.pythonFiles(workplan.groupDir(root)), filesOf(workplan.groupDir(root)).filter((f) => f.endsWith('.py')), records(root)], [[], [], []]);
});

test('the first copy to replace one with Python files keeps them and notes when it was in place, and the next start replaces nothing', () => {
  const root = tmp();
  const to = pythonCopy(root);
  const held = workplan.pythonFiles(to);
  assert.ok(held.includes(rel('hooks', 'plan-row.py')) && held.includes(rel('hooks', 'launcher.json')) && held.includes(rel('vendor', 'skillfind', 'skillfind', 'core.py')),
    'hooks/*.py, launcher.json and vendor/\'s *.py');
  const before = Date.now();
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, true);
  assert.equal(fs.readFileSync(path.join(to, rel('index.js')), 'utf8'), fs.readFileSync(path.join(SHIPPED, rel('index.js')), 'utf8'), 'this build\'s plugin');
  assert.deepEqual(workplan.pythonFiles(to), held, 'and the Python files of the copy it replaced');
  assert.deepEqual(records(root), [workplan.PYTHON_LEFT]);
  assert.ok(leftAt(root) >= before, 'noted once in place');
  const ino = fs.statSync(to).ino;
  for (let i = 0; i < 3; i++) assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, false, `start ${i + 2}`);
  assert.deepEqual([fs.statSync(to).ino, workplan.pythonFiles(to)], [ino, held], 'the same copy, its digest taken with them');
});

test('once every opencode program here started after that time, the next start leaves the Python files out and removes the records; while one is older, or the times cannot be read, they stay', async () => {
  const root = tmp();
  const to = pythonCopy(root);
  workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' });
  const at = leftAt(root);
  const held = workplan.pythonFiles(to);
  for (const starts of [async () => [at + 1000, at - 1], async () => [at], async () => null, async () => { throw new Error('no ps'); }]) {
    assert.equal(await workplan.notePythonGone({ root, machine: 'm1', starts }), false, String(starts));
  }
  assert.deepEqual(records(root), [workplan.PYTHON_LEFT], 'nothing written down');
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, false);
  assert.deepEqual(workplan.pythonFiles(to), held, 'and nothing removed');
  assert.equal(await workplan.notePythonGone({ root, machine: 'm1', starts: async () => [at + 1, at + 60000] }), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'plans', workplan.pythonClearFile('m1')), 'utf8')), { at });
  assert.equal(await workplan.notePythonGone({ root, machine: 'm1', starts: async () => { throw new Error('not asked again'); } }), true);
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, true);
  const fresh = tmp();
  workplan.install({ root: fresh, from: SHIPPED, build: NEW, machine: 'm1' });
  assert.deepEqual([workplan.pythonFiles(to), filesOf(to), records(root)], [[], filesOf(workplan.groupDir(fresh)), []],
    'the copy is this build\'s alone and both records are gone');
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, false);
  assert.equal(await workplan.notePythonGone({ root, machine: 'm1', starts: async () => [] }), false, 'nothing to wait for any more');
  assert.deepEqual(records(root), []);
});

test('with a home folder machines share, the Python files stay until each machine with a Python record rewritten within its time to live wrote it down', async () => {
  const root = tmp();
  const to = pythonCopy(root);
  workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' });
  const at = leftAt(root);
  const pythons = path.join(workplan.scriptsDir(root), 'pythons');
  fs.mkdirSync(pythons, { recursive: true });
  fs.writeFileSync(path.join(pythons, 'm2'), 'python3\npython3\n');
  fs.writeFileSync(path.join(pythons, 'm3'), 'python3\npython3\n');
  const old = new Date(Date.now() - 40 * 24 * 3600e3);
  fs.utimesSync(path.join(pythons, 'm3'), old, old);
  assert.equal(await workplan.notePythonGone({ root, machine: 'm1', starts: async () => [] }), true);
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, false, 'm2 has not written it down');
  assert.ok(workplan.pythonFiles(to).length > 0);
  assert.equal(await workplan.notePythonGone({ root, machine: 'm2', starts: async () => [at + 5] }), true);
  assert.equal(workplan.install({ root, from: SHIPPED, build: NEW, machine: 'm1' }).changed, true, 'm3\'s record is too old to wait for');
  assert.deepEqual([workplan.pythonFiles(to), records(root), fs.readdirSync(pythons).sort()], [[], [], ['m2', 'm3']],
    'the Python files and the records go; the machines\' Python records stay, for an earlier build\'s windows');
});

test('configFor gives OpenCode 2 the plugin folder and the rules to read the plans folder, by its given path and its real path', () => {
  const dir = path.join(os.tmpdir(), 'x', 'agent-work-plan');
  const real = fs.realpathSync(tmp());
  const plans = path.join(real, 'home', 'plans');
  const rules = (p) => [{ action: 'external_directory', resource: `${p}/*`, effect: 'allow' }, { action: 'read', resource: `${p}/*`, effect: 'allow' }];
  assert.deepEqual(workplan.configFor({ major: 2, minor: 4, patch: 1 }, { dir, plans }), { plugins: [dir], permissions: rules(plans) });
  assert.deepEqual(workplan.configFor(3, { dir, plans }), { plugins: [dir], permissions: rules(plans) });
  const link = path.join(fs.realpathSync(tmp()), 'link');
  fs.symlinkSync(real, link);
  const through = path.join(link, 'home', 'plans');
  assert.deepEqual(workplan.configFor(2, { dir, plans: through }).permissions, [...rules(through), ...rules(plans)],
    'a folder not made yet, reached through a link, is listed under its given and its real path');
  assert.deepEqual(workplan.configFor(2).permissions.slice(0, 2), rules(workplan.planDir()));
});

test('configFor gives OpenCode 1 a file URL of the plugin and nothing else', () => {
  const dir = path.join(os.tmpdir(), 'x', 'agent-work-plan');
  const v1 = workplan.configFor({ major: 1, minor: 19, patch: 6 }, { dir });
  assert.deepEqual(Object.keys(v1), ['plugin']);
  assert.equal(v1.plugin.length, 1);
  assert.equal(url.fileURLToPath(v1.plugin[0]), path.join(dir, 'index.js'));
  assert.deepEqual(workplan.configFor(null, { dir }), v1);
  assert.deepEqual(workplan.configFor(2).plugins, [workplan.pluginDir()]);
});

test('pluginEnv names the scripts folder, the home folder and the extension\'s source id', () => {
  assert.deepEqual(workplan.pluginEnv({ hooksDir: '/h/hooks', home: '/h' }),
    { AGENT_TOWER_CHAT_HOOKS_DIR: '/h/hooks', AGENT_TOWER_CHAT_HOME: '/h', AGENT_TOWER_OPENCODE_ID: 'opencode' });
  const env = workplan.pluginEnv();
  assert.equal(env.AGENT_TOWER_CHAT_HOOKS_DIR, workplan.scriptsDir());
  assert.equal(env.AGENT_TOWER_CHAT_HOME, require('../../src/paths').root());
});

test('support: OpenCode 2 keeps a work plan; OpenCode 1 and an unknown version say it needs OpenCode 2', () => {
  assert.deepEqual(workplan.support({ major: 2, minor: 4, patch: 1, text: '2.4.1' }), { workPlan: true, message: '' });
  const v1 = workplan.support({ major: 1, minor: 19, patch: 6, text: '1.19.6' });
  assert.equal(v1.workPlan, false);
  assert.match(v1.message, /needs OpenCode 2/);
  assert.match(v1.message, /1\.19\.6/);
  const unknown = workplan.support(null);
  assert.equal(unknown.workPlan, false);
  assert.match(unknown.message, /needs OpenCode 2/);
});

test('planDir is paths.plansDir(); planPath names a plan by an OpenCode session id and nothing else', () => {
  const saved = process.env.AGENT_TOWER_CHAT_HOME;
  process.env.AGENT_TOWER_CHAT_HOME = '/data/na';
  try {
    assert.equal(workplan.planDir(), path.join('/data/na', 'plans'));
    assert.equal(workplan.planPath(SID), path.join('/data/na', 'plans', `${SID}.json`));
    for (const bad of ['', '../x', 'ses_../../x', '0123abcd-4567-89ef-0123-456789abcdef', 'client-time-zone', null, 7]) {
      assert.equal(workplan.planPath(bad), null, String(bad));
    }
  } finally {
    if (saved === undefined) delete process.env.AGENT_TOWER_CHAT_HOME; else process.env.AGENT_TOWER_CHAT_HOME = saved;
  }
});

test('installSkills copies each <name>/SKILL.md beside the plugin and rewrites only what changed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'na-skills-'));
  const source = path.join(root, 'src');
  fs.mkdirSync(path.join(source, 'retitle'), { recursive: true });
  fs.mkdirSync(path.join(source, 'empty'), { recursive: true });
  fs.writeFileSync(path.join(source, 'retitle', 'SKILL.md'), '# Retitle\n');
  const first = workplan.installSkills({ root, source });
  assert.deepEqual([first.dir, first.changed], [workplan.skillsDir(root), ['retitle']]);
  assert.equal(fs.readFileSync(path.join(workplan.skillsDir(root), 'retitle', 'SKILL.md'), 'utf8'), '# Retitle\n');
  assert.deepEqual(workplan.installSkills({ root, source }).changed, [], 'nothing rewritten when it is the same');
  assert.ok(!fs.existsSync(path.join(workplan.skillsDir(root), 'empty')), 'a folder without a SKILL.md is not copied');
  assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'opencode-plugin', 'skills', 'retitle', 'SKILL.md')), 'the extension ships the retitle skill');
});
