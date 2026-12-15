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

test('while Claude Code loads another copy of the plugin, a pass registers nothing and writes nothing for the hooks', async () => {
  const t = make({ other: 'agent-work-plan@another-market' });
  await t.plan.start();
  assert.deepEqual([t.calls(), fs.existsSync(cw.planDir(t.config)), /agent-work-plan@another-market/.test((t.plan.problem() || {}).said || '')], [[], false, true]);
  t.plan.dispose();
});

test('a pass registers the plugin and writes config.json and the time zone', async () => {
  const t = make();
  await t.plan.start();
  const dir = cw.planDir(t.config);
  assert.deepEqual(t.calls(), [`plugin marketplace add ${cw.marketDir(t.home)}`, `plugin install ${cw.REF}`]);
  const config = json(path.join(dir, 'config.json'));
  assert.deepEqual([config.enabled, config.brief, config.tellTimeZone, config.replyImages, config.skillSearch, config.extensionMarkers], [true, true, true, true, 'auto', [t.storage]]);
  assert.deepEqual(json(path.join(dir, 'client-time-zone.json')), { timeZone: 'America/Los_Angeles' });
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
  assert.match(notices[0].message, /no installed extension keeps up to date\. It is disabled, and Agent Tower's work plan plugin is loaded instead/);
  await t.plan.sync();
  assert.equal(t.control.state.said.filter((s) => s.message.includes(stray)).length, 1, 'told once');
  t.plan.dispose();
});

test('a copy an installed extension keeps blocks the registration, its plans are read from its folder, and the user is told so', async () => {
  const other = 'agent-work-plan@kept-market';
  const t = withCopies({ [other]: storageOf('pub.installed') }, (id) => id === 'pub.installed');
  let fired = 0;
  t.plan.onDidChangePlansFrom(() => fired++);
  await t.plan.start();
  assert.deepEqual([t.calls(), cw.listed(t.config, cw.REF)], [[], false]);
  assert.match((t.plan.problem() || {}).said || '', /not registered beside it/);
  assert.equal(t.control.state.said.filter((s) => /Agent Tower shows the plans that plugin keeps, and leaves them to it/.test(s.message)).length, 1);
  assert.deepEqual([t.plan.plansFrom(), fired], [[path.join(t.config, 'plugins', 'data', 'agent-work-plan-kept-market')], 1],
    'the plans are read from the data folder Claude Code gives that copy, and the change is told once');
  assert.equal(fs.existsSync(path.join(t.config, 'plugins', 'data', 'agent-work-plan-kept-market')), false, 'nothing makes that folder');
  await t.plan.sync();
  assert.equal(fired, 1, 'a pass that finds the same is not told again');
  t.plan.dispose();
});

test('a copy an installed extension keeps that turns up after this one is registered has this one disabled, and enabled again once it goes', async () => {
  const t = withCopies({});
  await t.plan.start();
  assert.equal(cw.enabledIn(t.config, cw.REF), true);
  const other = 'agent-work-plan@kept-market';
  const r = JSON.parse(fs.readFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), 'utf8'));
  r.plugins[other] = [{ scope: 'user' }];
  fs.writeFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), JSON.stringify(r));
  fs.writeFileSync(path.join(t.config, 'plugins', 'known_marketplaces.json'), JSON.stringify({ 'kept-market': { source: { source: 'directory', path: t.root } } }));
  assert.deepEqual(t.plan.plansFrom(), [], 'while this copy is loaded its own plans are read');
  await t.plan.sync();
  assert.deepEqual([cw.enabledIn(t.config, cw.REF), fs.existsSync(path.join(cw.planDir(t.config), cw.YIELDED_MARKER))], [false, true]);
  assert.ok(t.calls().includes(`plugin disable ${cw.REF}`));
  assert.match((t.plan.problem() || {}).said || '', /disabled beside it/);
  assert.deepEqual(t.plan.plansFrom(), [cw.dataDirOf(other, t.config)], 'once disabled beside the other copy, the plans are read from that copy\'s folder');
  t.control.setConfig('agentTower.tokenMode', 'essential');
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(cw.enabledIn(t.config, cw.REF), false, 'a change of mode does not load it beside the other copy');
  const s = JSON.parse(fs.readFileSync(path.join(t.config, 'settings.json'), 'utf8'));
  s.enabledPlugins[other] = false;
  fs.writeFileSync(path.join(t.config, 'settings.json'), JSON.stringify(s));
  await t.plan.sync();
  assert.deepEqual([cw.enabledIn(t.config, cw.REF), fs.existsSync(path.join(cw.planDir(t.config), cw.YIELDED_MARKER))], [true, false]);
  assert.deepEqual(t.plan.plansFrom(), [], 'and enabled again, its own plans are read again');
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
  assert.equal(cw.listed(t.config, cw.REF), false, 'not registered while the other copy\'s extension is installed');
  present = false;
  for (const fn of listeners) fn();
  assert.ok(await until(() => cw.listed(t.config, cw.REF)), 'registered soon after the extension went');
  assert.equal(cw.enabledIn(t.config, stray), false);
  t.plan.dispose();
});

test('another extension registering its copy beside this one has this one disabled a few seconds later, without waiting for the next pass', async () => {
  const t = withCopies({}, () => true, { opts: { soonMs: 50, watchMs: 100 } });
  await t.plan.start();
  assert.equal(cw.enabledIn(t.config, cw.REF), true);
  const other = 'agent-work-plan@kept-market';
  await new Promise((res) => setTimeout(res, 300));
  const r = JSON.parse(fs.readFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), 'utf8'));
  r.plugins[other] = [{ scope: 'user' }];
  fs.writeFileSync(path.join(t.config, 'plugins', 'installed_plugins.json'), JSON.stringify(r, null, 2));
  fs.writeFileSync(path.join(t.config, 'plugins', 'known_marketplaces.json'), JSON.stringify({ 'kept-market': { source: { source: 'directory', path: storageOf('pub.beside') } } }));
  assert.ok(await until(() => !cw.enabledIn(t.config, cw.REF)), 'disabled once the record of installed plugins changed');
  assert.ok(t.calls().includes(`plugin disable ${cw.REF}`));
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
    OWN_SWITCHES.map((k) => [`Agent Tower: the token mode is All features, so ${k} has no effect until the mode is Custom.`, ['Switch to Custom']]));
  assert.deepEqual(t.control.state.configWrites.filter((w) => w[0] === 'agentTower.tokenMode').map((w) => w[1]), ['custom'], 'the button switches the mode to Custom');
  t.plan.dispose();
});
