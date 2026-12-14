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

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-')));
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

test('the staged plugin is fitted to the Python found: as it ships for python3, else every hook as the executable and its arguments', () => {
  const home = tmp();
  const plain = cw.stage({ home, python: { launcher: ['python3'], executable: '/usr/bin/python3' } });
  const again = cw.stage({ home, python: { launcher: ['python3'], executable: '/usr/bin/python3' } });
  const hooks = (h) => Object.values(json(path.join(cw.marketDir(h), cw.PLUGIN, 'hooks', 'hooks.json')).hooks).flat().flatMap((g) => g.hooks);
  const shipped = hooks(home);
  assert.deepEqual([plain.changed, again.changed], [true, false]);
  assert.ok(shipped.length > 5 && shipped.every((h) => /^python3 "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/[\w-]+\.py" "\$\{CLAUDE_PLUGIN_DATA\}"$/.test(h.command)),
    'every hook is python3 with its script and the plugin data folder');
  const other = cw.stage({ home, python: { launcher: ['py', '-3'], executable: 'C:/Py/python.exe' } });
  const fitted = hooks(home);
  assert.equal(other.changed, true);
  assert.ok(fitted.every((h) => h.command === 'C:/Py/python.exe' && h.args.length === 2 && /\/hooks\/[\w-]+\.py$/.test(h.args[0])));
  assert.deepEqual(json(path.join(cw.marketDir(home), cw.PLUGIN, 'hooks', 'launcher.json')), { row: ['py', '-3'] });
  assert.match(read(path.join(cw.marketDir(home), cw.PLUGIN, 'skills', 'maintain', 'SKILL.md')), /run with `py -3`\./);
  cw.stage({ home, python: null });
  assert.deepEqual([json(path.join(cw.marketDir(home), cw.PLUGIN, 'hooks', 'hooks.json')), fs.existsSync(path.join(cw.marketDir(home), cw.PLUGIN, 'skills'))],
    [{ hooks: {} }, false], 'with no Python, no hooks and no skills');
  assert.deepEqual(json(path.join(cw.marketDir(home), '.claude-plugin', 'marketplace.json')).name, cw.MARKETPLACE);
});

test('register stages the plugin and registers it with Claude Code once; a plugin Claude Code lists already is not registered again', async () => {
  const config = tmp(), home = tmp(), bin = tmp();
  const claude = fakeClaude(bin, config);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const python = { launcher: ['python3'], executable: '/usr/bin/python3' };
  const first = await cw.register({ claude: claude.file, env, config, home, python });
  assert.deepEqual([first.ok, first.changed, claude.calls()], [true, true, [`plugin marketplace add ${cw.marketDir(home)}`, `plugin install ${cw.REF}`]]);
  const again = await cw.register({ claude: claude.file, env, config, home, python });
  assert.deepEqual([again.ok, again.said, again.changed, claude.calls().length], [true, 'registered already', false, 2]);
  const none = await cw.register({ claude: '', env, config: tmp(), home: tmp(), python: null });
  assert.deepEqual([none.ok, none.step], [false, 'finding the claude program']);
});

test('others() lists the copies of the plugin from other marketplaces that Claude Code loads', () => {
  const config = tmp();
  assert.deepEqual(cw.others({ config }), []);
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2,
    plugins: { 'agent-work-plan@other-market': [{}], [cw.REF]: [{}], 'another-plugin@other-market': [{}] } }));
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { 'agent-work-plan@third': true, 'agent-work-plan@off': false } }));
  assert.deepEqual(cw.others({ config }), ['agent-work-plan@other-market', 'agent-work-plan@third'],
    'this plugin, another plugin and a copy turned off in settings.json are left out');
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


/* Conversation ids of the shape Claude Code gives, made up for the checks. */
const SID = (n) => `${String(n).padStart(8, '0')}-2222-4333-8444-${String(n).padStart(12, '0')}`;

/* A stand-in claude program that also takes the plugin out, as `claude plugin uninstall` and `marketplace remove` do. */
function fakeRemover(dir, config) {
  const log = path.join(dir, 'calls.log');
  const file = nodeProgram(dir, `const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), config = ${JSON.stringify(config)};
fs.appendFileSync(${JSON.stringify(log)}, args.join(' ') + '\\n');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const wr = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
const plugins = path.join(config, 'plugins', 'installed_plugins.json'), settings = path.join(config, 'settings.json');
if (args[1] === 'install' || (args[1] === 'marketplace' && args[2] === 'add')) {
  if (args[1] === 'install') { const r = rd(plugins, { plugins: {} }); r.plugins[args[2]] = []; wr(plugins, r); }
  process.exit(0);
}
if (args[1] === 'disable' || args[1] === 'enable') {
  const s = rd(settings, {}); const was = (s.enabledPlugins || {})[args[2]];
  if ((args[1] === 'enable') === (was !== false)) { console.error('Plugin ' + args[2] + ' is already ' + args[1] + 'd'); process.exit(1); }
  s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [args[2]]: args[1] === 'enable' }); wr(settings, s); process.exit(0);
}
if (args[1] === 'uninstall') {
  const r = rd(plugins, { plugins: {} }); delete r.plugins[args[2]]; wr(plugins, r);
  fs.rmSync(path.join(config, 'plugins', 'data', ${JSON.stringify(cw.DATA)}), { recursive: true, force: true });
  process.exit(0);
}
if (args[1] === 'marketplace' && args[2] === 'remove') process.exit(0);
process.exit(3);
`);
  return { file, calls: () => (read(log) || '').split('\n').filter(Boolean) };
}

test('sideFiles lists what the plans folder keeps for one conversation, and removeSessionFiles deletes those alone', () => {
  const dir = tmp();
  const a = SID(1), b = SID(2);
  for (const n of [`${a}.json`, `${a}.reply.json`, `${a}.title.json`, `${a}.skills-seen`, `${a}.tasks`, path.join('closed', `${a}.json`), path.join('stewards-told', `${a}.json`), `${b}.json`, 'config.json']) {
    write(path.join(dir, n), '{}');
  }
  fs.mkdirSync(path.join(dir, `${a}.json.lock`));
  const listed = cw.sideFiles(a, dir).map((f) => [path.relative(dir, f.path), f.plan]).sort();
  assert.deepEqual(listed, [[`${a}.json`, true], [`${a}.reply.json`, false], [`${a}.skills-seen`, false], [`${a}.tasks`, false], [`${a}.title.json`, false],
    [path.join('closed', `${a}.json`), true], [path.join('stewards-told', `${a}.json`), false]].sort());
  assert.deepEqual(cw.sideFiles('not-an-id', dir), []);
  const removed = cw.removeSessionFiles(a, dir).map((p) => path.relative(dir, p)).sort();
  assert.equal(removed.length, 8);
  assert.ok(removed.includes(`${a}.json.lock`));
  assert.deepEqual(fs.readdirSync(dir).sort(), [`${b}.json`, 'closed', 'config.json', 'stewards-told'].sort());
});

test('sweepOrphans deletes the files of a conversation whose transcript is gone and that nothing wrote for a week, and stale locks', () => {
  const config = tmp();
  const dir = cw.planDir(config);
  const now = Date.parse('2026-12-14T00:00:00Z');
  const old = now - 8 * 86400000, recent = now - 2 * 86400000;
  const gone = SID(11), fresh = SID(12), live = SID(13);
  write(path.join(config, 'projects', '-work-app', `${live}.jsonl`), '{}\n');
  for (const [id, at] of [[gone, old], [fresh, recent], [live, old]]) {
    write(path.join(dir, `${id}.json`), '{}', at);
    write(path.join(dir, `${id}.reply.json`), '{}', at);
  }
  write(path.join(dir, 'closed', `${gone}.json`), '{}', old);
  fs.mkdirSync(path.join(dir, `${live}.json.lock`));
  fs.utimesSync(path.join(dir, `${live}.json.lock`), old / 1000, old / 1000);
  write(path.join(dir, `${live}.json.4242.tmp`), '{', old);
  const r = cw.sweepOrphans({ config, now });
  assert.equal(r.why, '');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n !== 'closed').sort(), [`${fresh}.json`, `${fresh}.reply.json`, `${live}.json`, `${live}.reply.json`].sort());
  assert.deepEqual(fs.readdirSync(path.join(dir, 'closed')), []);
  assert.equal(r.deleted, 5);
  /* A projects folder that cannot be read takes no conversation as gone. */
  const config2 = tmp();
  write(path.join(cw.planDir(config2), `${gone}.json`), '{}', old);
  write(path.join(config2, 'projects'), 'not a folder');
  const r2 = cw.sweepOrphans({ config: config2, now });
  assert.match(r2.why, /could not all be read/);
  assert.ok(fs.existsSync(path.join(cw.planDir(config2), `${gone}.json`)));
});

test('stopLoading disables the plugin and drops the token mode\'s mark; load enables and registers it again', async () => {
  const config = tmp(), home = tmp(), bin = tmp();
  const claude = fakeRemover(bin, config);
  const python = { launcher: ['python3'], executable: '/usr/bin/python3' };
  assert.equal((await cw.register({ claude: claude.file, config, home, python })).ok, true);
  write(path.join(cw.planDir(config), cw.UNLOADED_MARKER), 'x');
  const stopped = await cw.stopLoading({ claude: claude.file, config });
  assert.equal(stopped.ok, true);
  assert.equal(cw.enabledIn(config, cw.REF), false);
  assert.equal(fs.existsSync(path.join(cw.planDir(config), cw.UNLOADED_MARKER)), false);
  assert.equal((await cw.stopLoading({ claude: claude.file, config })).ok, true, 'stopping it again is not a failure');
  const loaded = await cw.load({ claude: claude.file, config, home, python });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.enabled, true);
  assert.equal(cw.enabledIn(config, cw.REF), true);
  assert.equal((await cw.load({ claude: claude.file, config, home, python })).enabled, false, 'a plugin already loaded is left as it is');
});

test('unregister copies the plans aside and takes the plugin out of Claude Code; one not registered is left alone', async () => {
  const config = tmp(), home = tmp(), bin = tmp();
  const claude = fakeRemover(bin, config);
  const python = { launcher: ['python3'], executable: '/usr/bin/python3' };
  await cw.register({ claude: claude.file, config, home, python });
  const a = SID(21);
  write(path.join(cw.planDir(config), `${a}.json`), '{"nodes":[]}');
  write(path.join(cw.planDir(config), 'closed', `${a}.json`), '{"nodes":[]}');
  const r = await cw.unregister({ claude: claude.file, config, home, stamp: '20261214T010203' });
  assert.equal(r.ok, true);
  assert.equal(r.kept, path.join(home, 'backup', 'plans-20261214T010203', 'claude'));
  assert.equal(read(path.join(r.kept, `${a}.json`)), '{"nodes":[]}');
  assert.equal(read(path.join(r.kept, 'closed', `${a}.json`)), '{"nodes":[]}');
  assert.equal(cw.listed(config, cw.REF), false);
  assert.ok(claude.calls().includes(`plugin uninstall ${cw.REF}`));
  assert.ok(claude.calls().includes(`plugin marketplace remove ${cw.MARKETPLACE}`));
  const before = claude.calls().length;
  assert.equal((await cw.unregister({ claude: claude.file, config, home })).ok, true);
  assert.equal(claude.calls().length, before, 'nothing is run for a plugin Claude Code does not list');
});
