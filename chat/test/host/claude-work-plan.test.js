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
const { createClaudeWorkPlan, KEYS } = require('../../src/host/claude-work-plan');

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

/* `other` registers a copy of the plugin from another marketplace first. */
function make({ config: cfg = {}, other = '', find = PY } = {}) {
  const home = tmp(), config = tmp(), bin = tmp(), storage = tmp();
  if (other) {
    fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [other]: [] } }));
  }
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, cfg);
  const plan = createClaudeWorkPlan({ vscode, storage, find, log: process.env.CW_LOG ? (l) => console.error(l) : undefined, claude: fakeClaude(bin, config), env: { ...process.env, CLAUDE_CONFIG_DIR: config },
    home, zone: () => 'America/Los_Angeles' });
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  return { home, config, storage, vscode, control, plan, calls };
}

test('while Claude Code loads another copy of the plugin, a pass registers nothing and writes nothing for the hooks', async () => {
  const t = make({ other: 'agent-work-plan@another-market' });
  await t.plan.start();
  assert.deepEqual([t.calls(), fs.existsSync(cw.planDir(t.config)), /agent-work-plan@another-market/.test((t.plan.problem() || {}).said || '')], [[], false, true]);
  t.plan.dispose();
});

test('a pass registers the plugin and writes config.json and the time zone, and writes no switch record', async () => {
  const t = make();
  await t.plan.start();
  const dir = cw.planDir(t.config);
  assert.equal(fs.existsSync(path.join(t.home, 'switch.json')), false);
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
