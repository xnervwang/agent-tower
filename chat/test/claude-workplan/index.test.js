// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cw = require('../../src/claude-workplan');
const switchRecord = require('../../src/shared/switch-record');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-')));
const SID = 'aaaaaaaa-1111-4222-8333-444444444444';
const OTHER = 'bbbbbbbb-1111-4222-8333-444444444444';
const NEW = 'cccccccc-1111-4222-8333-444444444444';
const write = (file, text, at) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  if (at) fs.utimesSync(file, at / 1000, at / 1000);
};
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };

/* A program file running the Node script `body`: on Windows a claude.cmd that starts Node, as npm's launcher does. */
function nodeProgram(dir, body) {
  if (process.platform !== 'win32') {
    const file = path.join(dir, 'claude');
    fs.writeFileSync(file, `#!${process.execPath}\n${body}`, { mode: 0o755 });
    return file;
  }
  fs.writeFileSync(path.join(dir, 'claude.js'), body);
  const file = path.join(dir, 'claude.cmd');
  fs.writeFileSync(file, `@"${process.execPath}" "%~dp0claude.js" %*\r\n`);
  return file;
}

/* A stand-in for the claude program: records each call and keeps the records the real one keeps. */
function fakeClaude(dir, config, { fail = '' } = {}) {
  const log = path.join(dir, 'calls.log');
  const file = nodeProgram(dir, `const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), config = ${JSON.stringify(config)};
fs.appendFileSync(${JSON.stringify(log)}, args.join(' ') + '\\n');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const wr = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
const plugins = path.join(config, 'plugins', 'installed_plugins.json'), settings = path.join(config, 'settings.json');
if (${JSON.stringify(fail)} && args.join(' ').includes(${JSON.stringify(fail)})) { console.error('it failed'); process.exit(1); }
if (args[0] === 'plugin' && args[1] === 'marketplace' && args[2] === 'add') { console.log('added'); process.exit(0); }
if (args[0] === 'plugin' && args[1] === 'install') {
  const r = rd(plugins, { version: 2, plugins: {} }); r.plugins[args[2]] = [{ scope: 'user' }]; wr(plugins, r);
  const s = rd(settings, {}); s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [args[2]]: true }); wr(settings, s);
  console.log('installed'); process.exit(0);
}
if (args[0] === 'plugin' && (args[1] === 'disable' || args[1] === 'enable')) {
  const s = rd(settings, {}); s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [args[2]]: args[1] === 'enable' }); wr(settings, s);
  console.log(args[1] + 'd'); process.exit(0);
}
process.exit(3);
`);
  return { file, calls: () => (read(log) || '').split('\n').filter(Boolean) };
}

/* A Claude Code folder where Claude Code Plus kept plans: its plugin registered, its data folder under the new name. */
function legacyConfig(config, { registered = true } = {}) {
  const old = path.join(config, 'plugins', 'data', 'agent-work-plan-claude-code-plus');
  write(path.join(old, 'data-folder.json'), '{}');
  if (registered) {
    write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'agent-work-plan@claude-code-plus': [{ scope: 'user' }] } }));
    write(path.join(config, 'settings.json'), JSON.stringify({ theme: 'dark', enabledPlugins: { 'agent-work-plan@claude-code-plus': true } }));
  }
  return old;
}

test('the registration of Claude Code Plus\'s plugin is gone when the record does not list it under either name', () => {
  const config = tmp();
  const none = cw.legacyGone(config);
  write(path.join(config, 'plugins', 'installed_plugins.json'), '{ broken');
  const broken = cw.legacyGone(config);
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'agent-work-plan@claude-code-extras': [] } }));
  const earlier = cw.legacyGone(config);
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'agent-work-plan@agent-tower': [], 'other@x': [] } }));
  assert.deepEqual([none, broken, earlier, cw.legacyGone(config)], [true, false, false, true]);
});

test('oldTraces lists what of Claude Code Plus\'s work plan is on the machine, and a record that does not parse', () => {
  const config = tmp();
  const none = cw.oldTraces({ config });
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'agent-work-plan@agent-tower': [] } }));
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { 'agent-work-plan@agent-tower': true } }));
  write(path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower', 'config.json'), '{}');
  const own = cw.oldTraces({ config });
  write(path.join(config, 'plugins', 'installed_plugins.json'), '{ broken');
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { 'agent-work-plan@claude-code-extras': false } }));
  write(path.join(config, 'plugins', 'data', 'agent-work-plan-claude-code-extras', 'data-folder.json'), '{}');
  write(path.join(config, 'agent-work-plan-plans-1700000000000', `${SID}.json`), '{}');
  assert.deepEqual([none, own, cw.oldTraces({ config })], [[], [], [
    'installed_plugins.json does not parse',
    'agent-work-plan@claude-code-extras in settings.json',
    'plugins/data/agent-work-plan-claude-code-extras',
    'agent-work-plan-plans-1700000000000',
  ]]);
});

test('precopy copies Claude Code Plus\'s data folder while the part is legacy, only what changed, and leaves out windows, bytecode and settings', () => {
  const config = tmp(), home = tmp();
  const old = legacyConfig(config);
  write(path.join(old, `${SID}.json`), '{"nodes":[]}');
  write(path.join(old, 'closed', `${SID}.json`), '{"nodes":[]}');
  write(path.join(old, 'stewards.json'), '{}');
  write(path.join(old, 'relay', 'x.json'), '{}');
  write(path.join(old, 'windows', '123.json'), '{}');
  write(path.join(old, 'pycache', 'a.pyc'), 'x');
  write(path.join(old, 'config.json'), '{}');
  const first = cw.precopy({ config, home });
  const second = cw.precopy({ config, home });
  const to = cw.precopyDir(home);
  const got = [];
  const walk = (d, rel = '') => { for (const e of fs.readdirSync(path.join(d, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) walk(d, r); else got.push(r); } };
  walk(to);
  assert.deepEqual([first, second, got.sort()], [5, 0, [path.join('closed', `${SID}.json`), 'data-folder.json', path.join('relay', 'x.json'), `${SID}.json`, 'stewards.json'].sort()]);
  write(path.join(home, 'switch.json'), JSON.stringify({ format: 1, parts: { claude: { state: 'migrating' } } }));
  write(path.join(old, `${OTHER}.json`), '{}');
  assert.equal(cw.precopy({ config, home }), 0, 'not once the part has left legacy');
});

test('the plans are merged by file, each from the source that wrote it last, leaving out what does not parse and what is not a conversation\'s', () => {
  const root = tmp();
  const a = path.join(root, 'a'), b = path.join(root, 'b'), target = path.join(root, 'plugins', 'data', cw.DATA);
  const t0 = Date.now() - 100000;
  write(path.join(a, `${SID}.json`), '{"from":"a"}', t0 + 2000);
  write(path.join(b, `${SID}.json`), '{"from":"b"}', t0 + 1000);
  write(path.join(a, `${SID}.injected`), 'a', t0);
  write(path.join(b, `${OTHER}.json`), '{"from":"b"}', t0);
  write(path.join(b, 'closed', `${OTHER}.json`), '{"closed":1}', t0);
  write(path.join(a, `${NEW}.json`), '{ broken', t0);
  write(path.join(a, 'stewards.json'), '{}', t0);
  write(path.join(a, 'relay', `${SID}.json`), '{}', t0);
  const r = cw.mergePlans(target, [a, b, path.join(root, 'missing')]);
  assert.deepEqual([r.ok, r.copied, r.skipped], [true, 4, [`${NEW}.json`]]);
  assert.deepEqual([json(path.join(target, `${SID}.json`)), json(path.join(target, `${OTHER}.json`)), json(path.join(target, 'closed', `${OTHER}.json`)),
    fs.existsSync(path.join(target, 'stewards.json')), fs.existsSync(path.join(target, 'relay'))],
  [{ from: 'a' }, { from: 'b' }, { closed: 1 }, false, false]);
  assert.equal(Math.round(fs.statSync(path.join(target, `${SID}.json`)).mtimeMs / 1000), Math.round((t0 + 2000) / 1000), 'its time kept');
  /* Into a target that is there: a newer source file replaces its copy there, an older one does not. */
  write(path.join(target, `${OTHER}.json`), '{"from":"target"}', t0 + 5000);
  write(path.join(b, `${SID}.json`), '{"from":"b, later"}', t0 + 9000);
  const again = cw.mergePlans(target, [a, b]);
  assert.deepEqual([again.ok, json(path.join(target, `${SID}.json`)), json(path.join(target, `${OTHER}.json`))],
    [true, { from: 'b, later' }, { from: 'target' }]);
  assert.deepEqual(fs.readdirSync(path.dirname(target)).filter((n) => n.includes('.migrate-')), [], 'no folder left beside it');
  /* With nothing to take over, as on a machine Claude Code Plus never ran on, the target is made empty. */
  const empty = path.join(root, 'fresh', cw.DATA);
  const none = cw.mergePlans(empty, [path.join(root, 'missing'), '']);
  assert.deepEqual([none.ok, none.copied, fs.readdirSync(empty)], [true, 0, []]);
});

test('the staged plugin is fitted to the Python found: as it ships for python3, else every hook as the executable and its arguments', () => {
  const home = tmp();
  const plain = cw.stage({ home, python: { launcher: ['python3'], executable: '/usr/bin/python3' } });
  const again = cw.stage({ home, python: { launcher: ['python3'], executable: '/usr/bin/python3' } });
  const hooks = (h) => Object.values(json(path.join(cw.marketDir(h), cw.PLUGIN, 'hooks', 'hooks.json')).hooks).flat().flatMap((g) => g.hooks);
  const shipped = hooks(home);
  assert.deepEqual([plain.changed, again.changed], [true, false]);
  assert.ok(shipped.length > 5 && shipped.every((h) => /^python3 "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/gated\.py" "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/[\w-]+\.py" "\$\{CLAUDE_PLUGIN_DATA\}"$/.test(h.command)),
    'every hook goes through gated.py');
  const other = cw.stage({ home, python: { launcher: ['py', '-3'], executable: 'C:/Py/python.exe' } });
  const fitted = hooks(home);
  assert.equal(other.changed, true);
  assert.ok(fitted.every((h) => h.command === 'C:/Py/python.exe' && h.args.length === 3 && h.args[0].endsWith('/hooks/gated.py')));
  assert.deepEqual(json(path.join(cw.marketDir(home), cw.PLUGIN, 'hooks', 'launcher.json')), { row: ['py', '-3'] });
  assert.match(read(path.join(cw.marketDir(home), cw.PLUGIN, 'skills', 'maintain', 'SKILL.md')), /run with `py -3`\./);
  cw.stage({ home, python: null });
  assert.deepEqual([json(path.join(cw.marketDir(home), cw.PLUGIN, 'hooks', 'hooks.json')), fs.existsSync(path.join(cw.marketDir(home), cw.PLUGIN, 'skills'))],
    [{ hooks: {} }, false], 'with no Python, no hooks and no skills');
  assert.deepEqual(json(path.join(cw.marketDir(home), '.claude-plugin', 'marketplace.json')).name, cw.MARKETPLACE);
});

test('migrate takes the plans over: merged into this plugin\'s folder, this plugin registered, Claude Code Plus\'s disabled, the part at agent-tower', async () => {
  const config = tmp(), home = tmp(), bin = tmp();
  const old = legacyConfig(config);
  const t0 = Date.now() - 50000;
  write(path.join(old, `${SID}.json`), '{"from":"old"}', t0 + 1000);
  write(path.join(cw.precopyDir(home), `${SID}.json`), '{"from":"precopy"}', t0);
  write(path.join(cw.precopyDir(home), `${OTHER}.json`), '{"from":"precopy"}', t0);
  write(path.join(config, 'agent-work-plan-plans-20261101-120000', `${NEW}.json`), '{"from":"rescue, older"}', t0);
  write(path.join(config, 'agent-work-plan-plans-20261201-120000', `${NEW}.json`), '{"from":"rescue"}', t0);
  const claude = fakeClaude(bin, config);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const r = await cw.migrate({ claude: claude.file, env, config, home, python: { launcher: ['python3'], executable: '/usr/bin/python3' }, by: 'take-over' });
  const plans = cw.planDir(config);
  assert.deepEqual([r.ok, r.state, r.copied], [true, 'agent-tower', 3]);
  assert.deepEqual([json(path.join(plans, `${SID}.json`)), json(path.join(plans, `${OTHER}.json`)), json(path.join(plans, `${NEW}.json`))],
    [{ from: 'old' }, { from: 'precopy' }, { from: 'rescue' }]);
  assert.deepEqual(claude.calls(), [`plugin marketplace add ${cw.marketDir(home)}`, `plugin install ${cw.REF}`, 'plugin disable agent-work-plan@claude-code-plus']);
  const settings = json(path.join(config, 'settings.json'));
  assert.deepEqual([settings.theme, settings.enabledPlugins['agent-work-plan@claude-code-plus'], settings.enabledPlugins[cw.REF]], ['dark', false, true]);
  const rec = json(path.join(home, 'switch.json'));
  assert.deepEqual([rec.parts.claude.state, rec.parts.claude.by, switchRecord.read('supervisors', { home })], ['agent-tower', 'take-over', 'legacy']);
  assert.ok(fs.existsSync(path.join(old, `${SID}.json`)), 'Claude Code Plus\'s folder is only read');
  const twice = await cw.migrate({ claude: claude.file, env, config, home, python: null });
  assert.deepEqual([twice.ok, twice.state, claude.calls().length], [true, 'agent-tower', 3], 'once taken over, running again does nothing');
});

test('a migration a step of which fails stays at migrating and says which step; run again it ends the same', async () => {
  const config = tmp(), home = tmp(), bin = tmp();
  const old = legacyConfig(config);
  write(path.join(old, `${SID}.json`), '{"from":"old"}');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const none = await cw.migrate({ claude: '', env, config, home, python: null });
  assert.deepEqual([none.ok, none.state, none.step, switchRecord.read('claude', { home })], [false, 'migrating', 'finding the claude program', 'migrating']);
  const failing = fakeClaude(bin, config, { fail: 'plugin disable' });
  const half = await cw.migrate({ claude: failing.file, env, config, home, python: null });
  assert.deepEqual([half.ok, half.step, switchRecord.read('claude', { home }), cw.listed(config, cw.REF)], [false, 'claude plugin disable', 'migrating', true]);
  const bin2 = tmp();
  const working = fakeClaude(bin2, config);
  const done = await cw.migrate({ claude: working.file, env, config, home, python: null });
  assert.deepEqual([done.ok, done.state, working.calls()], [true, 'agent-tower', ['plugin disable agent-work-plan@claude-code-plus']],
    'registered already, so only the step that failed is done again');
  assert.deepEqual(json(path.join(cw.planDir(config), `${SID}.json`)), { from: 'old' });
});

test('dropOld disables a lone setting that still loads Claude Code Plus\'s plugin, and leaves one already off alone', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { 'agent-work-plan@claude-code-extras': true, 'agent-work-plan@claude-code-plus': false } }));
  const claude = fakeClaude(bin, config);
  const r = await cw.dropOld({ claude: claude.file, config });
  assert.deepEqual([r.ok, r.left, claude.calls()], [true, [], ['plugin disable agent-work-plan@claude-code-extras']]);
  assert.deepEqual(await cw.dropOld({ claude: claude.file, config }), { ok: true, left: [] });
});

test('the token mode unloads the plugin in Interface features and loads it again after, leaving a plugin the user disabled alone', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const claude = fakeClaude(bin, config);
  const steps = [];
  steps.push(await cw.followTokenMode({ unload: true, claude: claude.file, config }));
  steps.push(await cw.followTokenMode({ unload: true, claude: claude.file, config }));
  steps.push(await cw.followTokenMode({ unload: false, claude: claude.file, config }));
  steps.push(await cw.followTokenMode({ unload: false, claude: claude.file, config }));
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: false } }));
  steps.push(await cw.followTokenMode({ unload: true, claude: claude.file, config }));
  steps.push(await cw.followTokenMode({ unload: false, claude: claude.file, config }));
  assert.deepEqual(steps, ['unloaded', 'unloaded', 'loaded', 'left', 'left', 'left']);
  assert.deepEqual(claude.calls(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`]);
});

test('gated.py runs a hook only while the switch record gives Agent Tower the claude part, and only a hook beside it', (t) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { t.skip('no Python 3.7 or later here'); return; }
  const home = tmp();
  const hooks = path.join(cw.sourceDir(), cw.PLUGIN, 'hooks');
  const dir = tmp();
  for (const f of ['gated.py', 'switch_record.py']) fs.copyFileSync(path.join(hooks, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'probe.py'), 'import sys\nprint("ran", sys.argv[1:], sys.stdin.read())\nsys.exit(7)\n');
  const elsewhere = tmp();
  fs.writeFileSync(path.join(elsewhere, 'probe.py'), 'print("ran elsewhere")\n');
  /* Python takes the home folder from USERPROFILE on Windows, as Node does. */
  const run = (script) => cp.spawnSync(python, ['-B', path.join(dir, 'gated.py'), script, '/data'], { encoding: 'utf8', input: '{"x":1}', env: { ...process.env, HOME: home, USERPROFILE: home } });
  const before = run(path.join(dir, 'probe.py'));
  fs.mkdirSync(path.join(home, '.agent-tower'), { recursive: true });
  fs.writeFileSync(path.join(home, '.agent-tower', 'switch.json'), JSON.stringify({ format: 1, parts: { claude: { state: 'migrating' } } }));
  const migrating = run(path.join(dir, 'probe.py'));
  fs.writeFileSync(path.join(home, '.agent-tower', 'switch.json'), JSON.stringify({ format: 1, parts: { claude: { state: 'agent-tower' } } }));
  const after = run(path.join(dir, 'probe.py'));
  const outside = run(path.join(elsewhere, 'probe.py'));
  assert.deepEqual([before.status, before.stdout, migrating.status, migrating.stdout], [0, '', 0, '']);
  assert.deepEqual([after.status, after.stdout.trim()], [7, "ran ['/data'] {\"x\":1}"]);
  assert.deepEqual([outside.status, outside.stdout], [0, '']);
});
