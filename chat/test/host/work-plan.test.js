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
const workplan = require('../../src/workplan');
const hostWorkPlan = require('../../src/host/work-plan');
const runtime = require('../../src/shared/python-runtime');
const { createWorkPlan, KEYS } = hostWorkPlan;

const ROOT = path.join(__dirname, '..', '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-wp-'));
/* The plan offer and the reminders' quiet pattern at their defaults (src/host/plan-offer.js). */
const OFFER = { offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' };
/* Ids of a command to download python.org's build and one to look for Python again, neither of which is offered. */
const PYTHON_COMMANDS = ['agentTower.chat.downloadPython', 'agentTower.chat.findPython'];
const recordOf = (home) => path.join(home, 'opencode-plugin', 'agent-work-plan', 'hooks', 'pythons', require('../../src/claude-workplan/pythons').machineName());

function make({ trusted = true, find, config = {}, logs, extensionPath = ROOT } = {}) {
  const home = tmp();
  process.env.AGENT_TOWER_CHAT_HOME = home;
  const { vscode, control } = fake.create();
  vscode.workspace.isTrusted = trusted;
  Object.assign(control.state.config, config);
  const said = [];
  const storage = path.join(home, 'storage');
  const plan = createWorkPlan({ vscode, extensionPath, storage, tell: (t) => said.push(t), find: find || (async () => ({ launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' })),
    ...(logs ? { log: (l) => logs.push(l) } : {}) });
  const settingsFile = path.join(home, 'plans', 'config.json');
  const read = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  return { home, vscode, control, plan, said, storage, settingsFile, read };
}

test('the token mode decides the switches; in Custom our own settings do', () => {
  /* The time-zone note is the token mode's timeZone feature: on in Essential and All. The page draws reply images, so
     that note's switch is always on. Wake-ups, which have the plugin offer set_wakeup, are on in All alone. */
  const cases = [
    [{}, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'all' }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'essential' }, { enabled: true, brief: false, tellTimeZone: true, wakeUps: false, resources: false }],
    [{ 'agentTower.tokenMode': 'interface' }, { enabled: false, brief: false, tellTimeZone: false, wakeUps: false, resources: false }],
    [{ 'agentTower.tokenMode': 'interface', [KEYS.workPlan]: true, [KEYS.timeZone]: true, [KEYS.wakeUps]: true }, { enabled: false, brief: false, tellTimeZone: false, wakeUps: false, resources: false }],
    [{ 'agentTower.tokenMode': 'custom' }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'custom', [KEYS.conversationBrief]: false }, { enabled: true, brief: false, tellTimeZone: true, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'custom', [KEYS.workPlan]: false }, { enabled: false, brief: true, tellTimeZone: true, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'custom', [KEYS.timeZone]: false }, { enabled: true, brief: true, tellTimeZone: false, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'custom', [KEYS.wakeUps]: false }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: false, resources: true }],
    [{ 'agentTower.tokenMode': 'no-such-mode' }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true }],
    [{ 'agentTower.tokenMode': 'custom', [KEYS.resources]: false }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: false }],
    /* The scheduled-task tools are the token mode's scheduleTools feature, offered only while scheduled tasks are on. */
    [{ 'agentTower.chat.scheduledTasks': true }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true, scheduleTools: true }],
    [{ 'agentTower.tokenMode': 'essential', 'agentTower.chat.scheduledTasks': true }, { enabled: true, brief: false, tellTimeZone: true, wakeUps: false, resources: false }],
    [{ 'agentTower.tokenMode': 'interface', 'agentTower.chat.scheduledTasks': true }, { enabled: false, brief: false, tellTimeZone: false, wakeUps: false, resources: false }],
    [{ 'agentTower.tokenMode': 'custom', 'agentTower.chat.scheduledTasks': true }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true, scheduleTools: true }],
    [{ 'agentTower.tokenMode': 'custom', 'agentTower.chat.scheduledTasks': true, [KEYS.scheduleTools]: false }, { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true }],
  ];
  assert.equal(KEYS.timeZone, 'agentTower.chat.tellOpenCodeYourTimeZone');
  assert.equal(KEYS.wakeUps, 'agentTower.chat.opencode.wakeUps');
  assert.equal(KEYS.resources, 'agentTower.chat.resources');
  assert.equal(KEYS.scheduleTools, 'agentTower.chat.scheduleTools');
  for (const [config, want] of cases) {
    const { plan } = make({ config });
    const unloaded = config['agentTower.tokenMode'] === 'interface';
    assert.deepEqual(plan.values(), { scheduleTools: false, ...want, replyImages: !unloaded, skillSearch: unloaded ? 'off' : 'auto', unloaded, ...OFFER }, JSON.stringify(config));
    assert.equal(plan.brief(), want.enabled && want.brief);
    plan.dispose();
  }
});

test('start copies the plugin and its Node scripts, writes config.json with this storage as marker, and the Python launcher', async () => {
  const { home, plan, storage, read } = make({ find: async () => ({ launcher: ['py', '-3'], executable: 'C:/Py/python.exe', version: '3.12' }) });
  let fired = 0;
  plan.onDidChangeNotice(() => { fired++; });
  await plan.start();
  const dir = path.join(home, 'opencode-plugin', 'agent-work-plan');
  assert.ok(fs.existsSync(path.join(dir, 'index.js')));
  for (const n of ['plan_common.js', 'plan_agent.js', 'pycompat.js', 'inject-work-plan.js', 'nudge-work-plan.js', 'plan-row.js', 'resume-work-plan.js',
    'skill-search.js', 'tell-skill-search.js', 'run-hooks.js']) {
    assert.ok(fs.existsSync(path.join(dir, 'hooks', n)), n);
  }
  assert.deepEqual(fs.readdirSync(path.join(dir, 'hooks')).filter((n) => n.endsWith('.py')), [], 'the scripts run on Node: no Python script is copied');
  const vendored = path.join(ROOT, 'opencode-plugin', 'agent-work-plan', 'vendor', 'skillfind');
  for (const n of ['LICENSE.txt', 'skillfind/__init__.js', 'skillfind/__main__.js', 'skillfind/cli.js', 'skillfind/core.js',
    'skillfind/frontmatter.js', 'skillfind/pycompat.js', 'skillfind/reader.js', 'skillfind/store.js']) {
    assert.deepEqual(fs.readFileSync(path.join(dir, 'vendor', 'skillfind', n)), fs.readFileSync(path.join(vendored, n)), `skillfind's ${n} beside the scripts`);
  }
  assert.deepEqual(fs.readdirSync(path.join(dir, 'vendor', 'skillfind', 'skillfind')).filter((n) => n.endsWith('.py')), [], 'nor skillfind\'s Python');
  assert.ok(fs.existsSync(path.join(home, 'opencode-plugin', 'skills', 'skill-search', 'SKILL.md')), 'and the skill-search skill beside the others');
  assert.deepEqual(read(), { enabled: true, brief: true, tellTimeZone: true, wakeUps: true, resources: true, scheduleTools: false, replyImages: true, skillSearch: 'auto', unloaded: false, ...OFFER, extensionMarkers: [storage] });
  assert.ok(fs.existsSync(storage), 'the marker folder exists');
  assert.equal(fs.readFileSync(recordOf(home), 'utf8'), 'C:/Py/python.exe\npy\n-3\n', "this machine's Python record names the Python found");
  assert.equal(plan.python.executable, 'C:/Py/python.exe');
  assert.equal(plan.planNotice(), null);
  assert.ok(fired >= 1);
  await plan.start();
  plan.dispose();
});

test('a change of token mode rewrites config.json at once', async () => {
  const { control, plan, read } = make();
  await plan.start();
  control.setConfig('agentTower.tokenMode', 'interface');
  assert.deepEqual({ enabled: read().enabled, brief: read().brief, unloaded: read().unloaded }, { enabled: false, brief: false, unloaded: true });
  control.setConfig('agentTower.tokenMode', 'essential');
  assert.deepEqual({ enabled: read().enabled, brief: read().brief, unloaded: read().unloaded, wakeUps: read().wakeUps }, { enabled: true, brief: false, unloaded: false, wakeUps: false });
  control.setConfig('agentTower.tokenMode', 'custom');
  control.setConfig(KEYS.wakeUps, false);
  assert.equal(read().wakeUps, false, 'agentTower.chat.opencode.wakeUps is written at once in Custom');
  control.setConfig(KEYS.wakeUps, true);
  assert.equal(read().wakeUps, true);
  control.setConfig(KEYS.conversationBrief, false);
  assert.equal(read().brief, false);
  control.setConfig(KEYS.conversationBrief, true);
  assert.equal(read().brief, true);
  control.setConfig('agentTower.chat.workPlanOfferMinTurns', 5);
  control.setConfig('agentTower.chat.workPlanOfferMinToolCalls', -1);
  control.setConfig('agentTower.chat.workPlanQuietWhenReplyMatches', '^Relayed');
  assert.deepEqual([read().offerMinTurns, read().offerMinToolCalls, read().quietWhenReplyMatches], [5, 25, '^Relayed'],
    'the plan offer and the quiet pattern are rewritten at once, and a count out of range keeps its default');
  plan.dispose();
});

test('config.json\'s skillSearch follows agentTower.skillSearch as soon as it changes, and is off in Interface features', async () => {
  const { control, plan, read } = make({ config: { 'agentTower.skillSearch': 'on' } });
  await plan.start();
  assert.equal(read().skillSearch, 'on');
  control.setConfig('agentTower.skillSearch', 'off');
  assert.equal(read().skillSearch, 'off');
  control.setConfig('agentTower.skillSearch', 'auto');
  assert.equal(read().skillSearch, 'auto');
  control.setConfig('agentTower.skillSearch', 'on');
  control.setConfig('agentTower.tokenMode', 'interface');
  assert.equal(read().skillSearch, 'off', 'Interface features turns it off');
  control.setConfig('agentTower.tokenMode', 'essential');
  assert.equal(read().skillSearch, 'on', 'Essential features keeps the setting\'s value');
  control.setConfig('agentTower.skillSearch', 'sometimes');
  assert.equal(read().skillSearch, 'auto', 'an unknown value counts as auto');
  plan.dispose();
});

test('our switch changed outside Custom says it has no effect, once, with Switch to Custom', async () => {
  const { control, plan } = make({ config: { 'agentTower.tokenMode': 'all' } });
  control.setConfig(KEYS.workPlan, false);
  control.setConfig(KEYS.workPlan, true);
  await new Promise((r) => setImmediate(r));
  const notes = control.state.said.filter((s) => /has no effect until the mode is Custom/.test(s.message));
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0].buttons, ['Switch to Custom']);
  plan.dispose();
});

test('with no Python, start asks nothing, shows nothing, puts no row above the plan and registers no command for Python; the record says there is none', async () => {
  /* On a machine python.org has an embeddable build for, too. */
  const build = runtime.build;
  const shared = process.env.AGENT_WORK_PLAN_HOME;
  runtime.build = () => ({ name: 'amd64', sha256: '', size: 1, url: '' });
  process.env.AGENT_WORK_PLAN_HOME = tmp();
  try {
    const { home, control, plan, said } = make({ find: async () => null });
    await plan.start();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(control.state.said.map((s) => s.message), [], 'no question and no notification');
    assert.deepEqual(said, []);
    assert.deepEqual(control.state.progress, [], 'nothing is downloaded');
    assert.equal(plan.planNotice(), null, 'no row above the plan');
    assert.deepEqual(control.state.registered.filter((id) => /python/i.test(id)), [], 'no command for Python');
    assert.equal(plan.python, null);
    assert.equal(fs.readFileSync(recordOf(home), 'utf8'), '', "this machine's record says it has no Python");
    plan.dispose();
  } finally {
    runtime.build = build;
    if (shared === undefined) delete process.env.AGENT_WORK_PLAN_HOME; else process.env.AGENT_WORK_PLAN_HOME = shared;
  }
});

test('the work plan gives no row, command or way to look again for Python: only what the look at the start found', async () => {
  assert.deepEqual(['DOWNLOAD', 'RETRY'].filter((k) => k in hostWorkPlan), [], 'no command ids exported');
  let looks = 0;
  const { plan } = make({ find: async () => { looks++; return null; } });
  await plan.start();
  await plan.start();
  assert.equal(looks, 1, 'Python is looked for once, at the start');
  assert.deepEqual(['pythonNotice', 'findPython'].filter((k) => k in plan), []);
  plan.dispose();
});

test('package.json offers no command to download Python or to look for it again, in the palette or any menu', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.contributes.commands.filter((c) => PYTHON_COMMANDS.includes(c.command) || /Python/.test(c.title)).map((c) => c.command), []);
  assert.deepEqual(Object.entries(pkg.contributes.menus).flatMap(([where, items]) => items.filter((i) => PYTHON_COMMANDS.includes(i.command)).map((i) => `${where}: ${i.command}`)), []);
  assert.deepEqual([].concat(pkg.contributes.keybindings || []).filter((k) => PYTHON_COMMANDS.includes(k.command)), []);
  for (const f of ['package.nls.json', 'package.nls.zh-cn.json']) {
    const text = fs.readFileSync(path.join(ROOT, '..', f), 'utf8');
    assert.deepEqual(PYTHON_COMMANDS.filter((id) => text.includes(id)), [], f);
  }
});

test('no Python is no row above the plan, and a plugin that could not be copied still has its row', async () => {
  const none = make({ find: async () => null });
  await none.plan.start();
  assert.equal(none.plan.planNotice(), null, 'no Python');
  none.plan.dispose();
  const broken = make({ find: async () => null, extensionPath: tmp() });
  await broken.plan.start();
  const row = broken.plan.planNotice();
  assert.equal(row && row.title, 'The work plan plugin is not in place', 'no plugin to copy, and no Python either');
  assert.deepEqual([row.description, row.command, row.arguments], ['reload the window to try again', 'workbench.action.reloadWindow', []]);
  assert.match(row.detail, /^Copying the work plan plugin failed: [\s\S]+ Until then the plugin adds nothing to the conversations\.$/);
  broken.plan.dispose();
});

test('on OpenCode 1 the notice that the work plan needs OpenCode 2 shows once per workspace and version, and a row above the plan keeps it; on OpenCode 2 neither shows', () => {
  const { plan, said } = make();
  assert.equal(plan.checkVersion({ major: 2, text: '2.4.1' }).workPlan, true);
  assert.deepEqual(said, []);
  assert.equal(plan.planNotice(), null);
  const s = plan.checkVersion({ major: 1, text: '1.19.6' });
  assert.equal(s.workPlan, false);
  plan.checkVersion({ major: 1, text: '1.19.6' });
  assert.deepEqual(said, ['The work plan needs OpenCode 2, and this is OpenCode 1.19.6. Update OpenCode to keep a work plan in these conversations.']);
  const row = plan.planNotice();
  assert.equal(row.title, 'Work plans need OpenCode 2');
  assert.equal(row.description, 'OpenCode 1.19.6 is in use');
  assert.deepEqual([row.command, row.arguments], ['workbench.action.openSettings', ['agentTower.chat.opencode.path']]);
  plan.checkVersion({ major: 2, text: '2.4.1' });
  assert.equal(plan.planNotice(), null);
  plan.dispose();

  /* A reload is a new extension host with the same workspace state: the notice is not shown again for the same version. */
  const store = new Map();
  const memo = { get: (k, d) => (store.has(k) ? store.get(k) : d), update: async (k, v) => { store.set(k, v); } };
  const said2 = [];
  const { vscode } = fake.create();
  for (let i = 0; i < 2; i++) {
    const p = createWorkPlan({ vscode, extensionPath: ROOT, storage: tmp(), memo, tell: (t) => said2.push(t) });
    p.checkVersion({ major: 1, text: '1.19.6' });
    assert.equal(p.planNotice().title, 'Work plans need OpenCode 2');
    p.dispose();
  }
  assert.equal(said2.length, 1);
  const p3 = createWorkPlan({ vscode, extensionPath: ROOT, storage: tmp(), memo, tell: (t) => said2.push(t) });
  p3.checkVersion({ major: 1, text: '1.19.7' });
  assert.equal(said2.length, 2, 'another version is said again');
  p3.dispose();
});

test('launch adds the plugin environment and configuration to the settings OpenCode starts with', async () => {
  const { home, plan } = make();
  assert.deepEqual(plan.launch({ env: { AWS_PROFILE: 'p' } }), { env: { AWS_PROFILE: 'p' }, quietFolder: null }, 'nothing while the plugin is not in place');
  await plan.start();
  const o = plan.launch({ binaryPath: '/x/opencode', permissions: true, env: { AWS_PROFILE: 'p' } });
  assert.equal(o.binaryPath, '/x/opencode');
  assert.equal(o.permissions, true);
  assert.deepEqual(o.env, { AWS_PROFILE: 'p', AGENT_TOWER_CHAT_HOOKS_DIR: workplan.scriptsDir(home), AGENT_TOWER_CHAT_HOME: home, AGENT_TOWER_OPENCODE_ID: 'opencode' });
  assert.deepEqual(o.config(2).plugins, [workplan.pluginDir(home)]);
  assert.ok(o.config(2).permissions.some((r) => r.action === 'read' && r.resource === `${path.join(home, 'plans')}/*`));
  assert.match(o.config(1).plugin[0], /^file:\/\/.*\/agent-work-plan\/index\.js$/);
  /* Writes into a conversation's own image folder go without asking (src/opencode/quiet-writes.js). */
  assert.equal(o.quietFolder('ses_df3c20000ffeFakeSession016'), path.join(home, 'scratch', 'ses_df3c20000ffeFakeSession016'));
  assert.equal(o.quietFolder('../x'), null);
  assert.deepEqual(plan.launch(undefined).env, { AGENT_TOWER_CHAT_HOOKS_DIR: workplan.scriptsDir(home), AGENT_TOWER_CHAT_HOME: home, AGENT_TOWER_OPENCODE_ID: 'opencode' });
  const record = path.join(workplan.scriptsDir(home), 'pythons', require('../../src/claude-workplan/pythons').machineName());
  const old = new Date(Date.now() - 40 * 86400e3);
  fs.utimesSync(record, old, old);
  plan.launch({});
  assert.ok(Date.now() - fs.statSync(record).mtimeMs < 60e3, "each start of OpenCode marks this machine's Python record as rewritten");
  plan.dispose();
});

test('in Restricted Mode nothing is copied or written', async () => {
  const { home, plan } = make({ trusted: false });
  await plan.start();
  assert.deepEqual(fs.readdirSync(home), []);
  assert.equal(plan.writeSettings(), false);
  plan.dispose();
});

test('agentTower.chat.replyImages off writes replyImages false, so that the plugin no longer tells the model the page shows images', () => {
  const { plan } = make({ config: { 'agentTower.chat.replyImages': false } });
  assert.equal(plan.values().replyImages, false);
  plan.dispose();
  const on = make({});
  assert.equal(on.plan.values().replyImages, true);
  on.plan.dispose();
});

/* The OpenCode plugin this extension ships with one line added, so that its digest differs from this build's copy. */
function otherBuildsPlugin() {
  const from = path.join(tmp(), 'opencode-plugin');
  fs.cpSync(path.join(ROOT, 'opencode-plugin'), from, { recursive: true, filter: (p) => path.basename(p) !== '__pycache__' });
  fs.appendFileSync(path.join(from, 'agent-work-plan', 'index.js'), '\n// another build\n');
  return from;
}

test('a copy a newer build put in place is left there, and the log names that build as a note with no build id gives it', async () => {
  const logs = [];
  const { home, plan } = make({ logs });
  workplan.install({ root: home, from: otherBuildsPlugin(), build: { version: '99.0.0', installed: 1797225800604, build: 'abcdef123456' } });
  await plan.start();
  assert.ok(logs.includes(`work plan plugin: the copy a newer build of Agent Tower put in ${workplan.pluginDir(home)} (99.0.0, installed 2026-12-14T05:23:20.604Z, build abcdef123456) is left in place`),
    logs.join('\n'));
  plan.dispose();
});

test('a copy a newer build put in place is left there, and the log names that build\'s package by the build id its note has', async () => {
  const logs = [];
  const { home, plan } = make({ logs });
  const id = '34db0a2da164.20261220T031512345Z';
  workplan.install({ root: home, from: otherBuildsPlugin(), build: { version: '99.0.0', installed: 1797225800604, id, build: 'abcdef123456' } });
  await plan.start();
  assert.ok(logs.includes(`work plan plugin: the copy a newer build of Agent Tower put in ${workplan.pluginDir(home)} (99.0.0, installed 2026-12-14T05:23:20.604Z, build ${id}, host copy abcdef123456) is left in place`),
    logs.join('\n'));
  plan.dispose();
});
