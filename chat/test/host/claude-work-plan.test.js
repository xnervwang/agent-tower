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

function make({ config: cfg = { 'agentTower.takeOverFromPlusExtensions': true }, legacy = 'gone', find = PY } = {}) {
  const home = tmp(), config = tmp(), bin = tmp(), storage = tmp();
  if (legacy === 'registered') {
    fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'agent-work-plan@claude-code-plus': [] } }));
  }
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, cfg);
  const plan = createClaudeWorkPlan({ vscode, storage, find, log: process.env.CW_LOG ? (l) => console.error(l) : undefined, claude: fakeClaude(bin, config), env: { ...process.env, CLAUDE_CONFIG_DIR: config },
    home, zone: () => 'America/Los_Angeles' });
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  return { home, config, storage, vscode, control, plan, calls };
}

/* Each way Claude Code Plus's work plan can still be on the machine. */
const TRACES = {
  'its plugin in installed_plugins.json': (c) => { fs.mkdirSync(path.join(c, 'plugins'), { recursive: true }); fs.writeFileSync(path.join(c, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'agent-work-plan@claude-code-extras': [] } })); },
  'its plugin in settings.json': (c) => fs.writeFileSync(path.join(c, 'settings.json'), JSON.stringify({ enabledPlugins: { 'agent-work-plan@claude-code-plus': false } })),
  'its plans\' folder': (c) => fs.mkdirSync(path.join(c, 'plugins', 'data', 'agent-work-plan-claude-code-plus'), { recursive: true }),
  'a copy of its plans an uninstall left': (c) => fs.mkdirSync(path.join(c, 'agent-work-plan-plans-1700000000000'), { recursive: true }),
};

for (const [what, put] of Object.entries(TRACES)) {
  test(`with agentTower.takeOverFromPlusExtensions off and ${what}, a pass writes nothing, also once the record says agent-tower`, async () => {
    const t = make({ config: {} });
    put(t.config);
    assert.equal(cw.oldTraces({ config: t.config }).length, 1);
    await t.plan.start();
    const after = [fs.existsSync(path.join(t.home, 'switch.json')), t.calls(), fs.existsSync(cw.planDir(t.config)), fs.existsSync(cw.precopyDir(t.home))];
    fs.writeFileSync(path.join(t.home, 'switch.json'), JSON.stringify({ format: 1, parts: { claude: { state: 'agent-tower', since: 1, by: 'host' } } }));
    await t.plan.sync();
    assert.deepEqual([...after, t.calls(), fs.existsSync(cw.planDir(t.config)), t.plan.writeZone('America/Los_Angeles')],
      [false, [], false, false, [], false, false]);
    t.plan.dispose();
  });
}

test('with agentTower.takeOverFromPlusExtensions off and nothing of Claude Code Plus\'s work plan on the machine, a pass registers the plugin and moves the claude part to agent-tower', async () => {
  const t = make({ config: {} });
  assert.deepEqual(cw.oldTraces({ config: t.config }), []);
  await t.plan.start();
  assert.equal(json(path.join(t.home, 'switch.json')).parts.claude.state, 'agent-tower');
  assert.deepEqual(t.calls(), [`plugin marketplace add ${cw.marketDir(t.home)}`, `plugin install ${cw.REF}`]);
  assert.equal(json(path.join(cw.planDir(t.config), 'config.json')).enabled, true);
  t.plan.dispose();
});

test('while Claude Code Plus\'s plugin is registered, a pass only copies its plans aside and writes nothing for the hooks', async () => {
  const t = make({ legacy: 'registered' });
  const old = path.join(t.config, 'plugins', 'data', 'agent-work-plan-claude-code-extras');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'aaaaaaaa-1111-4222-8333-444444444444.json'), '{}');
  await t.plan.start();
  assert.deepEqual([fs.existsSync(path.join(t.home, 'switch.json')), t.calls(), fs.existsSync(cw.planDir(t.config)),
    fs.existsSync(path.join(cw.precopyDir(t.home), 'aaaaaaaa-1111-4222-8333-444444444444.json'))], [false, [], false, true]);
  t.plan.dispose();
});

test('once Claude Code Plus\'s plugin is gone, a pass takes the plans over, registers the plugin and writes config.json and the time zone', async () => {
  const t = make();
  await t.plan.start();
  const dir = cw.planDir(t.config);
  assert.equal(json(path.join(t.home, 'switch.json')).parts.claude.state, 'agent-tower');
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
  assert.deepEqual([fs.existsSync(path.join(t.home, 'switch.json')), t.calls()], [false, []]);
  t.control.grantTrust();
  assert.ok(await until(() => ((json(path.join(t.home, 'switch.json')) || {}).parts || {}).claude?.state === 'agent-tower'));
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
  const t = make({ config: { 'agentTower.takeOverFromPlusExtensions': true, 'agentTower.chat.replyImages': false } });
  await t.plan.start();
  assert.equal(json(path.join(cw.planDir(t.config), 'config.json')).replyImages, false);
  t.plan.dispose();
});
