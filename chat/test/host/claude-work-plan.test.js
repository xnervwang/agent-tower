// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const cw = require('../../src/claude-workplan');
const hookSettings = require('../../src/shared/hook-settings');
const pythons = require('../../src/claude-workplan/pythons');
const { createClaudeWorkPlan, KEYS, OWN_SWITCHES } = require('../../src/host/claude-work-plan');
const { KEYS: WORK_PLAN_KEYS } = require('../../src/host/work-plan');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-claude-wp-')));
const PY = async () => ({ launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' });
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
/* What a pass does in the background, the claude commands among it: on Windows each starts cmd.exe and Node. */
const until = async (fn) => { const end = Date.now() + 10000; while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); return fn(); };

/* A stand-in claude program that keeps the records the real one keeps for install and disable; on Windows a
   claude.cmd that starts Node, as npm's launcher does. */
function fakeClaude(dir, config) {
  const body = `const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), c = ${JSON.stringify(config)};
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const wr = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
fs.appendFileSync(${JSON.stringify(path.join(dir, 'calls'))}, a.join(' ') + '\\n');
if (a[1] === 'install') { const r = rd(path.join(c, 'plugins', 'installed_plugins.json'), { plugins: {} }); r.plugins[a[2]] = []; wr(path.join(c, 'plugins', 'installed_plugins.json'), r); }
if (a[1] === 'disable' || a[1] === 'enable') { const s = rd(path.join(c, 'settings.json'), {}); s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [a[2]]: a[1] === 'enable' }); wr(path.join(c, 'settings.json'), s); }
`;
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

/* `other` registers a copy of the plugin from another marketplace first; `before(config)` runs before the plugin is made,
   and `logs` gets what it logs. */
function make({ config: cfg = {}, other = '', find = PY, before, logs } = {}) {
  const home = tmp(), config = tmp(), bin = tmp(), storage = tmp();
  if (before) before(config);
  if (other) {
    fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [other]: [] } }));
  }
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, cfg);
  const log = logs ? (l) => logs.push(l) : process.env.CW_LOG ? (l) => console.error(l) : undefined;
  const plan = createClaudeWorkPlan({ vscode, storage, find, log, claude: fakeClaude(bin, config), env: { ...process.env, CLAUDE_CONFIG_DIR: config },
    home, zone: () => 'America/Los_Angeles' });
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  return { home, config, storage, vscode, control, plan, calls };
}

test('a pass that takes the plans Claude Code Plus\'s uninstall copied out says so in the log', async () => {
  const logs = [];
  const id = '00000000-3333-4333-8333-000000000001';
  const t = make({ logs, before: (config) => {
    const copy = path.join(config, `${cw.COPY_PREFIX}20261201-120000`);
    fs.mkdirSync(copy, { recursive: true });
    fs.writeFileSync(path.join(copy, `${id}.json`), JSON.stringify({ title: 'From the copy', nodes: [] }));
  } });
  await t.plan.start();
  assert.ok(fs.existsSync(path.join(cw.planDir(t.config), `${id}.json`)), 'the plan is taken into the plans folder');
  assert.ok(logs.includes(`Claude Code work plan: 1 file(s) taken from Claude Code Plus's plan copies ${cw.COPY_PREFIX}20261201-120000`), logs.join('\n'));
  t.plan.dispose();
});

test('while Claude Code loads another copy of the plugin, a pass still registers this one and writes config.json for the hooks', async () => {
  const t = make({ other: 'agent-work-plan@another-market' });
  await t.plan.start();
  assert.deepEqual([t.calls().includes(`plugin install ${cw.REF}`), fs.existsSync(path.join(cw.planDir(t.config), 'config.json')), t.plan.problem()], [true, true, null]);
  t.plan.dispose();
});

test('a pass registers the plugin and writes config.json and the time zone', async () => {
  const t = make();
  await t.plan.start();
  const dir = cw.planDir(t.config);
  assert.deepEqual(t.calls(), [`plugin marketplace add ${cw.marketDir(t.home)}`, `plugin install ${cw.REF}`]);
  const config = json(path.join(dir, 'config.json'));
  assert.deepEqual([config.enabled, config.brief, config.tellTimeZone, config.replyImages, config.skillSearch, config.extensionMarkers], [true, true, true, true, 'auto', [t.storage]]);
  assert.deepEqual(json(hookSettings.zoneFile(dir, pythons.machineName())), { timeZone: 'America/Los_Angeles' }, 'the time zone is in this machine\'s file');
  await t.plan.sync();
  assert.equal(t.calls().length, 2, 'a later pass registers nothing again');
  t.plan.dispose();
});

test('the token mode decides what config.json says, and in Custom the chat\'s own settings do; Interface unloads the plugin and the next mode loads it', async () => {
  const t = make();
  await t.plan.start();
  const dir = cw.planDir(t.config);
  t.control.setConfig('agentTower.tokenMode', 'essential');
  assert.deepEqual([json(path.join(dir, 'config.json')).brief, json(path.join(dir, 'config.json')).tellTimeZone], [false, true]);
  t.control.setConfig('agentTower.tokenMode', 'custom');
  t.control.setConfig(KEYS.timeZone, false);
  assert.deepEqual([json(path.join(dir, 'config.json')).brief, json(path.join(dir, 'config.json')).tellTimeZone], [true, false]);
  t.control.setConfig('agentTower.tokenMode', 'interface');
  assert.ok(await until(() => t.calls().includes(`plugin disable ${cw.REF}`)));
  assert.equal(json(path.join(dir, 'config.json')).enabled, false);
  t.control.setConfig('agentTower.tokenMode', 'all');
  assert.ok(await until(() => t.calls().includes(`plugin enable ${cw.REF}`)));
  assert.equal(KEYS.timeZone, 'agentTower.chat.tellClaudeYourTimeZone');
  t.plan.dispose();
});

test('in Restricted Mode nothing runs until the workspace is trusted', async () => {
  const t = make();
  t.vscode.workspace.isTrusted = false;
  await t.plan.start();
  assert.deepEqual(t.calls(), []);
  t.control.grantTrust();
  assert.ok(await until(() => t.calls().includes(`plugin install ${cw.REF}`)));
  t.plan.dispose();
});

test('with no Python the plugin is staged without hooks, and the first pass after one turns up stages them', async () => {
  let python = null;
  const t = make({ find: async () => python });
  await t.plan.start();
  const hooks = () => json(path.join(cw.marketDir(t.home), cw.PLUGIN, 'hooks', 'hooks.json'));
  assert.deepEqual([t.plan.python, hooks()], [null, { hooks: {} }]);
  python = await PY();
  await t.plan.sync();
  assert.equal(t.plan.python.executable, '/usr/bin/python3');
  assert.ok(Object.keys(hooks().hooks).length > 0, 'the hooks are staged once Python is found');
  t.plan.dispose();
});

test('agentTower.chat.replyImages off goes to config.json as replyImages false', async () => {
  const t = make({ config: { 'agentTower.chat.replyImages': false } });
  await t.plan.start();
  assert.equal(json(path.join(cw.planDir(t.config), 'config.json')).replyImages, false);
  t.plan.dispose();
});

const SID = (n) => `${String(n).padStart(8, '0')}-3333-4444-8555-${String(n).padStart(12, '0')}`;

test('the first pass of each day deletes the plan files of conversations that are gone and were left a week', async () => {
  let at = Date.parse('2026-12-14T10:00:00');
  const t = make();
  const plan2 = createClaudeWorkPlan({ vscode: t.vscode, storage: t.storage, find: PY, claude: path.join(t.home, 'no-claude'), env: { ...process.env, CLAUDE_CONFIG_DIR: t.config }, home: t.home, now: () => at });
  const dir = cw.planDir(t.config);
  const old = at - 9 * 86400000;
  const put = (name) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), '{}'); fs.utimesSync(path.join(dir, name), old / 1000, old / 1000); };
  fs.mkdirSync(path.join(t.config, 'projects'), { recursive: true });
  put(`${SID(1)}.json`);
  const first = plan2.sweep();
  assert.equal(first.deleted, 1);
  put(`${SID(2)}.json`);
  assert.equal(plan2.sweep(), null, 'once a day');
  at += 86400000;
  assert.equal(plan2.sweep().deleted, 1, 'and again the next day');
  plan2.dispose();
  t.plan.dispose();
});

test('Stop Loading and Install the Work Plan Plugin disable the plugin and enable it again; describe and remove name a conversation\'s files', async () => {
  const t = make();
  await t.plan.start();
  assert.equal((await t.plan.stopLoading()).ok, true);
  assert.equal(cw.enabledIn(t.config, cw.REF), false);
  await t.plan.sync();
  assert.equal(cw.enabledIn(t.config, cw.REF), false, 'a pass does not load a plugin the user stopped');
  const r = await t.plan.load();
  assert.equal(r.ok, true);
  assert.equal(cw.enabledIn(t.config, cw.REF), true);
  const id = SID(5);
  fs.writeFileSync(path.join(cw.planDir(t.config), `${id}.json`), '{}');
  fs.writeFileSync(path.join(cw.planDir(t.config), `${id}.reply.json`), '{}');
  assert.deepEqual(t.plan.describe(id).map((f) => [path.basename(f.path), f.plan]), [[`${id}.json`, true], [`${id}.reply.json`, false]]);
  assert.equal(t.plan.remove(id).length, 2);
  assert.deepEqual(t.plan.describe(id), []);
  t.plan.dispose();
});

test('the Stop Loading command asks first and does nothing when not confirmed; the Install command loads the plugin again', async () => {
  const t = make();
  await t.plan.start();
  const { COMMANDS } = require('../../src/host/claude-work-plan');
  t.control.state.answers.push(['Stop Claude Code loading the work plan plugin?', undefined]);
  assert.equal(await t.vscode.commands.executeCommand(COMMANDS.stop), false);
  assert.equal(cw.enabledIn(t.config, cw.REF), true, 'not confirmed: still loaded');
  t.control.state.answers.length = 0;
  t.control.state.answers.push(['Stop Claude Code loading the work plan plugin?', 'Stop loading it']);
  assert.equal(await t.vscode.commands.executeCommand(COMMANDS.stop), true);
  assert.equal(cw.enabledIn(t.config, cw.REF), false);
  assert.equal(await t.vscode.commands.executeCommand(COMMANDS.install), true);
  assert.equal(cw.enabledIn(t.config, cw.REF), true);
  t.plan.dispose();
  assert.ok([COMMANDS.stop, COMMANDS.install].every((c) => t.control.state.unregistered.includes(c)), 'dispose unregisters both');
});

/* A work plan with Claude Code's records of other copies, `copies` { ref: marketplace folder }, and `installed` for the
   extensions said to be installed. */
function withCopies(copies, installed = () => false, extra = {}) {
  const home = tmp(), config = tmp(), bin = tmp(), storage = tmp(), root = tmp();
  const plugins = {}, known = {};
  for (const [ref, dir] of Object.entries(copies)) { plugins[ref] = [{ scope: 'user' }]; known[ref.split('@')[1]] = { source: { source: 'directory', path: dir }, installLocation: dir }; }
  fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
  fs.writeFileSync(path.join(config, 'plugins', 'known_marketplaces.json'), JSON.stringify(known));
  const { vscode, control } = fake.create();
  Object.assign(vscode, extra.vscode || {});
  const plan = createClaudeWorkPlan({ vscode, storage, find: PY, claude: fakeClaude(bin, config), env: { ...process.env, CLAUDE_CONFIG_DIR: config },
    home, installed, zone: () => 'America/Los_Angeles', ...(extra.opts || {}) });
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  return { home, config, storage, root, vscode, control, plan, calls };
}
const storageOf = (id) => path.join(os.tmpdir(), 'na-host-claude-wp-gs', 'User', 'globalStorage', id, 'work-plan-plugin');

test('a copy left registered by an extension no longer installed is disabled, this one registered in its place, and the user told once', async () => {
  const stray = 'agent-work-plan@left-market';
  const t = withCopies({ [stray]: storageOf('pub.uninstalled') });
  await t.plan.start();
  assert.deepEqual(t.calls(), [`plugin disable ${stray}`, `plugin marketplace add ${cw.marketDir(t.home)}`, `plugin install ${cw.REF}`]);
  assert.deepEqual([cw.enabledIn(t.config, stray), cw.listed(t.config, cw.REF), cw.enabledIn(t.config, cw.REF)], [false, true, true]);
  assert.ok(fs.existsSync(path.join(cw.planDir(t.config), 'config.json')), 'the hooks get their settings');
  const notices = t.control.state.said.filter((s) => s.message.includes(stray));
  assert.equal(notices.length, 1);
  assert.match(notices[0].message, /disabled agent-work-plan@left-market in Claude Code, since no installed extension keeps that work plan plugin up to date\. Claude Code conversations started from now on load Agent Tower's instead/);
  assert.deepEqual(notices[0].buttons, ['OK'], 'with a button, so that VS Code shows it whole');
  await t.plan.sync();
  assert.equal(t.control.state.said.filter((s) => s.message.includes(stray)).length, 1, 'told once');
  t.plan.dispose();
});

test('beside a copy an installed extension keeps, this one is registered and loaded, and its own plans are read', async () => {
  const other = 'agent-work-plan@kept-market';
  const t = withCopies({ [other]: storageOf('pub.installed') }, (id) => id === 'pub.installed');
  await t.plan.start();
  assert.deepEqual([cw.listed(t.config, cw.REF), cw.enabledIn(t.config, cw.REF), cw.enabledIn(t.config, other)], [true, true, true],
    'the kept copy is left enabled');
  assert.equal(t.plan.problem(), null);
  assert.equal(t.control.state.said.filter((s) => s.message.includes(other)).length, 0, 'nothing is said about the kept copy');
  assert.deepEqual(t.plan.plansFrom(), [], 'the plans are this copy\'s');
  t.plan.dispose();
});

test('a copy registered by an extension Agent Tower replaces is disabled even while that extension is installed, and this one is loaded in its place', async () => {
  const old = 'agent-work-plan@claude-code-plus';
  const t = withCopies({ [old]: storageOf('xnervwang.claude-code-plus') }, () => true);
  await t.plan.start();
  assert.deepEqual([cw.enabledIn(t.config, old), cw.listed(t.config, cw.REF), cw.enabledIn(t.config, cw.REF)], [false, true, true]);
  assert.ok(t.calls().includes(`plugin disable ${old}`));
  t.plan.dispose();
});

test('this copy, which an earlier build disabled beside another one, is loaded again by the next pass and its marker removed', async () => {
  const t = withCopies({});
  await t.plan.start();
  const other = 'agent-work-plan@kept-market';
  const r = JSON.parse(fs.readFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), 'utf8'));
  r.plugins[other] = [{ scope: 'user' }];
  fs.writeFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), JSON.stringify(r));
  fs.writeFileSync(path.join(t.config, 'plugins', 'known_marketplaces.json'), JSON.stringify({ 'kept-market': { source: { source: 'directory', path: t.root } } }));
  const s = json(path.join(t.config, 'settings.json')) || {};
  s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [cw.REF]: false });
  fs.writeFileSync(path.join(t.config, 'settings.json'), JSON.stringify(s));
  fs.writeFileSync(path.join(cw.planDir(t.config), cw.YIELDED_MARKER), 'an earlier build\n');
  await t.plan.sync();
  assert.deepEqual([cw.enabledIn(t.config, cw.REF), fs.existsSync(path.join(cw.planDir(t.config), cw.YIELDED_MARKER)), cw.enabledIn(t.config, other)], [true, false, true]);
  assert.deepEqual(t.plan.plansFrom(), [], 'once loaded, it reads its own plans');
  t.plan.dispose();
});

test('in Interface features config.json keeps replyImages as agentTower.chat.replyImages says, so a running conversation is not told images stopped', async () => {
  const t = make();
  await t.plan.start();
  const dir = cw.planDir(t.config);
  t.control.setConfig('agentTower.tokenMode', 'interface');
  assert.ok(await until(() => t.calls().includes(`plugin disable ${cw.REF}`)));
  assert.deepEqual([json(path.join(dir, 'config.json')).enabled, json(path.join(dir, 'config.json')).replyImages], [false, true]);
  t.control.setConfig('agentTower.chat.replyImages', false);
  assert.equal(json(path.join(dir, 'config.json')).replyImages, false);
  t.plan.dispose();
});

test('an extension installed or uninstalled in this window runs a pass a few seconds later', async () => {
  const listeners = [];
  const stray = 'agent-work-plan@left-market';
  let present = true;
  const extensions = { getExtension: () => undefined, onDidChange: (fn) => { listeners.push(fn); return { dispose() {} }; } };
  const t = withCopies({ [stray]: storageOf('pub.going') }, (id) => id === 'pub.going' && present, { vscode: { extensions }, opts: { soonMs: 50 } });
  await t.plan.start();
  assert.deepEqual([cw.listed(t.config, cw.REF), cw.enabledIn(t.config, stray)], [true, true], 'registered beside the other copy while its extension is installed');
  present = false;
  for (const fn of listeners) fn();
  assert.ok(await until(() => !cw.enabledIn(t.config, stray)), 'the other copy is disabled soon after its extension is uninstalled');
  t.plan.dispose();
});

test('this one stays loaded when another extension registers its copy beside it', async () => {
  const t = withCopies({}, () => true, { opts: { soonMs: 50, watchMs: 100 } });
  await t.plan.start();
  assert.equal(cw.enabledIn(t.config, cw.REF), true);
  const other = 'agent-work-plan@kept-market';
  await new Promise((res) => setTimeout(res, 300));
  const r = JSON.parse(fs.readFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), 'utf8'));
  r.plugins[other] = [{ scope: 'user' }];
  fs.writeFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), JSON.stringify(r, null, 2));
  fs.writeFileSync(path.join(t.config, 'plugins', 'known_marketplaces.json'), JSON.stringify({ 'kept-market': { source: { source: 'directory', path: storageOf('pub.beside') } } }));
  await new Promise((res) => setTimeout(res, 600));
  assert.equal(cw.enabledIn(t.config, cw.REF), true, 'still loaded after the record of installed plugins changed');
  assert.ok(!t.calls().includes(`plugin disable ${cw.REF}`));
  t.plan.dispose();
});

test('outside Custom, a switch only Claude Code conversations have says once that it has no effect, with Switch to Custom; the shared ones are left to the OpenCode work plan', async () => {
  assert.deepEqual(OWN_SWITCHES, ['agentTower.chat.tellClaudeYourTimeZone', 'agentTower.chat.claude.detachedEndNotices']);
  assert.deepEqual(OWN_SWITCHES.filter((k) => Object.values(WORK_PLAN_KEYS).includes(k)), [], 'none of them is one src/host/work-plan.js tells about');
  const t = make({ config: { 'agentTower.tokenMode': 'all' } });
  t.control.state.answers.push(['agentTower.chat.claude.detachedEndNotices', 'Switch to Custom']);
  for (const key of [...OWN_SWITCHES, KEYS.workPlan, KEYS.conversationBrief]) { t.control.setConfig(key, false); t.control.setConfig(key, true); }
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  const told = t.control.state.said.filter((s) => s.message.includes('has no effect until the mode is Custom'));
  assert.deepEqual(told.map((s) => [s.message, s.buttons]),
    OWN_SWITCHES.map((k) => [`The token mode is All features, so ${k} has no effect until the mode is Custom.`, ['Switch to Custom']]));
  assert.deepEqual(t.control.state.configWrites.filter((w) => w[0] === 'agentTower.tokenMode').map((w) => w[1]), ['custom'], 'the button switches the mode to Custom');
  t.plan.dispose();
});

test('two windows whose token modes differ: the one whose mode was taken up last decides whether Claude Code loads the plugin, and the other leaves settings.json alone', async () => {
  const home = tmp(), config = tmp(), bin = tmp();
  const claude = fakeClaude(bin, config);
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  const toggles = () => calls().filter((c) => / (disable|enable) /.test(` ${c} `));
  let at = 1000;
  const windowOf = (mode, logs) => {
    const { vscode, control } = fake.create();
    control.state.config['agentTower.tokenMode'] = mode;
    const plan = createClaudeWorkPlan({ vscode, storage: tmp(), find: PY, claude, env: { ...process.env, CLAUDE_CONFIG_DIR: config }, home, now: () => at,
      log: (l) => logs.push(l), zone: () => 'America/Los_Angeles' });
    return { control, plan };
  };
  /* A window that keeps Interface features, as one whose editor lost its connection keeps the settings it had... */
  const staleLogs = [];
  const stale = windowOf('interface', staleLogs);
  await stale.plan.start();
  assert.deepEqual(toggles(), [`plugin disable ${cw.REF}`]);
  /* ...and one opened later, after the user picked All features. */
  at = 2000;
  const fresh = windowOf('all', []);
  await fresh.plan.start();
  assert.deepEqual(toggles(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`]);
  for (let i = 0; i < 5; i++) { await stale.plan.sync(); await fresh.plan.sync(); }
  assert.deepEqual(toggles().length, 2, 'passes in both windows run claude plugin disable and enable no more');
  assert.equal(cw.enabledIn(config, cw.REF), true);
  assert.equal(staleLogs.filter((l) => l.includes('leaves Claude Code\'s settings as they are')).length, 1, `said once: ${staleLogs.join('\n')}`);
  /* The user then picks Interface features in the window that kept it: its choice is the latest now. */
  at = 3000;
  stale.control.setConfig('agentTower.tokenMode', 'essential');
  at = 4000;
  stale.control.setConfig('agentTower.tokenMode', 'interface');
  assert.ok(await until(() => toggles().length === 3), toggles().join('\n'));
  for (let i = 0; i < 5; i++) { await fresh.plan.sync(); await stale.plan.sync(); }
  assert.deepEqual(toggles().slice(2), [`plugin disable ${cw.REF}`], 'the other window does not load it again');
  assert.equal(cw.enabledIn(config, cw.REF), false);
  assert.deepEqual([cw.loadingChoice({ home, config }).mode, cw.loadingChoice({ home, config }).at, cw.loadingChoice({ home, config }).how], ['interface', 4000, 'changed']);
  stale.plan.dispose();
  fresh.plan.dispose();
});

/* A process that stands for the extension host of a window running an earlier build; stop() resolves once it has
   exited and been collected. */
function idle() {
  const p = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e9)'], { stdio: 'ignore' });
  const done = new Promise((resolve) => { p.once('exit', () => resolve()); });
  return { pid: p.pid, stop: () => { if (p.exitCode === null && p.signalCode === null) p.kill(); return done; } };
}
/* One window of this build in token mode `mode`, sharing Claude Code's folder `config`, and `older()`, a pass of a
   window of a build that keeps no record of the choice and has the other mode. */
function beside(mode, { shared }) {
  const home = tmp(), config = tmp(), bin = tmp();
  const claude = fakeClaude(bin, config);
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  const toggles = () => calls().filter((c) => / (disable|enable) /.test(` ${c} `));
  const logs = [];
  const { vscode, control } = fake.create();
  control.state.config['agentTower.tokenMode'] = mode;
  const plan = createClaudeWorkPlan({ vscode, storage: tmp(), find: PY, claude, env: { ...process.env, CLAUDE_CONFIG_DIR: config }, home, shared,
    log: (l) => logs.push(l), zone: () => 'America/Los_Angeles' });
  const older = () => cw.follow({ unload: mode !== 'interface', claude, config });
  return { config, control, plan, toggles, logs, older };
}

test('a window whose token mode a window of an earlier build undoes twice leaves Claude Code\'s settings, tells the user once which window it is, and follows again once that window has gone', async (t) => {
  const shared = tmp();
  const old = idle();
  t.after(old.stop);
  fs.mkdirSync(path.join(shared, 'supervisors', 'windows'), { recursive: true });
  fs.writeFileSync(path.join(shared, 'supervisors', 'windows', `${old.pid}.json`), JSON.stringify({ at: Date.now(), pid: old.pid, name: 'old-project', folders: [], sessions: [] }));
  const w = beside('interface', { shared });
  await w.plan.start();
  for (let i = 0; i < 5; i++) { await w.older(); await w.plan.sync(); }
  assert.deepEqual(w.toggles(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`]);
  assert.equal(cw.enabledIn(w.config, cw.REF), true);
  const notices = w.control.state.said.filter((s) => s.message.includes('work plan plugin was turned back'));
  assert.equal(notices.length, 1, w.control.state.said.map((s) => s.message).join('\n'));
  assert.match(notices[0].message, /Claude Code's work plan plugin was turned back on twice after this window turned it off for the token mode Interface features\. The window of old-project runs an earlier version of Agent Tower, which does not leave this to the window whose token mode was chosen last\. So this window now leaves Claude Code's settings as they are; reload or close that window, and this one follows its token mode again once it has gone\./);
  assert.deepEqual(notices[0].buttons, ['OK']);
  assert.equal(w.logs.filter((l) => l.includes('leaves them as they are until')).length, 1, w.logs.join('\n'));
  await old.stop();
  await w.plan.sync();
  assert.deepEqual(w.toggles().slice(4), [`plugin disable ${cw.REF}`]);
  assert.ok(w.logs.some((l) => l.includes('following the token mode (Interface features) again, as the windows that changed it back have gone')), w.logs.join('\n'));
  w.plan.dispose();
});

test('when no window can be named, a window whose token mode is undone twice says so and follows again once the user changes the mode in it', async () => {
  const w = beside('all', { shared: tmp() });
  await w.plan.start();
  for (let i = 0; i < 5; i++) { await w.older(); await w.plan.sync(); }
  assert.deepEqual(w.toggles(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`]);
  const notices = w.control.state.said.filter((s) => s.message.includes('work plan plugin was turned back'));
  assert.equal(notices.length, 1, w.control.state.said.map((s) => s.message).join('\n'));
  assert.match(notices[0].message, /Claude Code's work plan plugin was turned back off twice after this window turned it on for the token mode All features, most likely by a window that runs an earlier version of Agent Tower\. So this window now leaves Claude Code's settings as they are; reload or close that window, then change the token mode here, and this one follows it again\./);
  w.control.setConfig('agentTower.tokenMode', 'essential');
  /* The window follows the mode one change at a time, so the pass waited for here follows only after the change above
     has: its plugin enable has exited and its line is in the log. Waiting for the call itself would not do, as the
     stand-in claude notes it before it exits. */
  await w.plan.sync();
  assert.deepEqual(w.toggles().slice(5), [`plugin enable ${cw.REF}`]);
  assert.ok(w.logs.some((l) => l.includes('again, as it was changed in this window')), w.logs.join('\n'));
  w.plan.dispose();
});

test('what this window has Claude Code do itself, as the Install command does, never counts as its change undone', async () => {
  const w = beside('interface', { shared: tmp() });
  await w.plan.start();
  for (let i = 0; i < 3; i++) assert.equal((await w.plan.load()).ok, true);
  await w.plan.sync();
  assert.deepEqual(w.toggles(), [`plugin disable ${cw.REF}`, ...Array(3).fill([`plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`]).flat()]);
  assert.equal(cw.enabledIn(w.config, cw.REF), false);
  assert.equal(w.control.state.said.filter((s) => s.message.includes('work plan plugin was turned back')).length, 0);
  w.plan.dispose();
});

/* A copy of the plugin this extension ships with one hook script changed, so that its digest differs from this build's. */
function otherBuildsPlugin() {
  const dir = path.join(tmp(), 'claude-plugin');
  fs.cpSync(cw.sourceDir(), dir, { recursive: true, filter: (p) => path.basename(p) !== '__pycache__' });
  fs.appendFileSync(path.join(dir, cw.PLUGIN, 'hooks', 'inject-work-plan.py'), '\n# another build\n');
  return dir;
}
const PY_FOUND = { launcher: ['python3'], executable: '/usr/bin/python3' };

test('a copy a newer build staged is left in place, and the log names that build as a note with no build id gives it', async () => {
  const logs = [];
  const t = make({ logs });
  cw.stage({ from: otherBuildsPlugin(), home: t.home, python: PY_FOUND, build: { version: '99.0.0', installed: 1797225800604, build: 'abcdef123456' } });
  await t.plan.start();
  assert.ok(logs.includes('Claude Code work plan: the copy a newer build of Agent Tower staged (99.0.0, installed 2026-12-14T05:23:20.604Z, build abcdef123456) is left in place'),
    logs.join('\n'));
  t.plan.dispose();
});

test('a copy a newer build staged is left in place, and the log names that build\'s package by the build id its note has', async () => {
  const logs = [];
  const t = make({ logs });
  const id = '34db0a2da164.20261220T031512345Z';
  cw.stage({ from: otherBuildsPlugin(), home: t.home, python: PY_FOUND, build: { version: '99.0.0', installed: 1797225800604, id, build: 'abcdef123456' } });
  await t.plan.start();
  assert.ok(logs.includes(`Claude Code work plan: the copy a newer build of Agent Tower staged (99.0.0, installed 2026-12-14T05:23:20.604Z, build ${id}, host copy abcdef123456) is left in place`),
    logs.join('\n'));
  t.plan.dispose();
});
