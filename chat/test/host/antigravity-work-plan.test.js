// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Antigravity conversations in a window (src/host/antigravity-work-plan.js): at activation, in a
 * trusted workspace, the plugin is installed into ~/.gemini/config/plugins and its hooks' config.json and the reader's
 * time zone are written; the token mode's Interface features turns the plugin off in its own plugin.json, and the next
 * mode turns it on again; a plugin the user turned off in Antigravity's config.json stays off. Another plugin's folder
 * of the same name is left alone. Skill search is off in the plugin's settings whatever agentTower.skillSearch says.
 * In Custom, agentTower.chat.tellAntigravityYourTimeZone decides the time-zone note,
 * and a change of it in another mode says once that it has no effect there. A copy a newer build of Agent Tower put in
 * place is left there by this window's passes, and the log says so once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const plugin = require('../../../src/engines/antigravity/plugin');
const { createAntigravityWorkPlan } = require('../../src/host/antigravity-work-plan');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'at-host-agy-plan-')));
/* No agy runs: a copy fitted to Python is replaced with none of its conversations left. */
const NO_AGY = Object.freeze({ list: () => [], running: () => false });
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };

function setUp({ trusted = true, ...more } = {}) {
  const user = tmp(), storage = tmp();
  const { vscode, control } = fake.create();
  vscode.workspace.isTrusted = trusted;
  const home = plugin.homeIn({}, user);
  const lines = [];
  const plan = createAntigravityWorkPlan({ vscode, storage, userHome: user, platform: 'linux', agy: NO_AGY, zone: () => 'Europe/Paris', log: (l) => lines.push(l), ...more });
  return { vscode, control, home, plan, lines };
}

/* The Antigravity engine as a window sees it, whose pluginReview() answers what `agy plugin list --json` would say of
   the work plan plugin in `home`: `enabled` its `enabled`; it counts its calls. */
function reviewing(at) {
  const e = { calls: 0, enabled: false, applies: true, path: null,
    async pluginReview() {
      e.calls += 1;
      if (!e.applies) return { applies: false, version: '1.6.1', listed: false, enabled: null, path: '', command: '', failed: '' };
      return { applies: true, version: '1.6.7', listed: true, enabled: e.enabled, path: e.path === null ? plugin.pluginDir(at.home) : e.path, command: 'agy plugin list --json', failed: '' };
    } };
  return e;
}

test('at activation the plugin is installed and its settings and the reader\'s zone are written', async () => {
  const { home, plan } = setUp();
  try {
    await plan.start();
    const settings = json(path.join(plugin.planDir(home), 'config.json'));
    assert.deepEqual([plugin.status({ home }).ours, plugin.status({ home }).loaded, settings && settings.enabled, settings && settings.unloaded,
      fs.readdirSync(plugin.planDir(home)).some((n) => /time-zone/.test(n)), plan.planOn(true)],
    [true, true, true, false, true, true]);
    assert.equal(fs.existsSync(plugin.configFile(home)), false, 'Antigravity\'s own config.json is not written');
  } finally { plan.dispose(); }
});

test('skill search stays off in its settings, whatever agentTower.skillSearch says: agy loads its skills itself', async () => {
  const { control, home, plan } = setUp();
  try {
    const read = () => json(path.join(plugin.planDir(home), 'config.json')).skillSearch;
    await plan.start();
    const at = [read()];
    for (const value of ['on', 'auto']) {
      control.setConfig('agentTower.skillSearch', value);
      await plan.sync();
      at.push(read());
    }
    assert.deepEqual(at, ['off', 'off', 'off']);
  } finally { plan.dispose(); }
});

test('Interface features turns the plugin off in its own plugin.json, and the next mode turns it on again', async () => {
  const { control, home, plan } = setUp();
  try {
    await plan.start();
    control.setConfig('agentTower.tokenMode', 'interface');
    await plan.sync();
    const off = [json(path.join(plugin.pluginDir(home), 'plugin.json')).disabled, json(path.join(plugin.planDir(home), 'config.json')).unloaded, plan.planOn(false), plan.planOn(true)];
    control.setConfig('agentTower.tokenMode', 'all');
    await plan.sync();
    const on = [json(path.join(plugin.pluginDir(home), 'plugin.json')).disabled, json(path.join(plugin.planDir(home), 'config.json')).unloaded, plan.planOn(true)];
    assert.deepEqual([off, on], [[true, true, false, false], [undefined, false, true]]);
  } finally { plan.dispose(); }
});

test('a plugin the user turned off in Antigravity stays off, and the window says the plan does not run', async () => {
  const { home, plan } = setUp();
  try {
    await plan.start();
    fs.writeFileSync(plugin.configFile(home), JSON.stringify({ plugins: { 'agent-work-plan': { enabled: false } } }));
    plan.again();
    await plan.sync();
    assert.deepEqual([plan.planOn(false), plan.planOn(true), json(plugin.configFile(home))], [true, false, { plugins: { 'agent-work-plan': { enabled: false } } }]);
  } finally { plan.dispose(); }
});

test('in Restricted Mode nothing is installed, and another plugin\'s folder of the same name is left alone', async () => {
  const a = setUp({ trusted: false });
  try {
    await a.plan.start();
    assert.equal(fs.existsSync(path.join(a.home, 'config')), false);
  } finally { a.plan.dispose(); }
  const b = setUp();
  fs.mkdirSync(plugin.pluginDir(b.home), { recursive: true });
  fs.writeFileSync(path.join(plugin.pluginDir(b.home), 'plugin.json'), '{"name":"agent-work-plan"}');
  try {
    await b.plan.start();
    assert.deepEqual([fs.readFileSync(path.join(plugin.pluginDir(b.home), 'plugin.json'), 'utf8'), b.plan.planOn(true)], ['{"name":"agent-work-plan"}', false]);
  } finally { b.plan.dispose(); }
});

test('the time-zone note follows agentTower.chat.tellAntigravityYourTimeZone in Custom, and the token mode in the other modes', async () => {
  const { control, home, plan } = setUp();
  const zoneOn = () => json(path.join(plugin.planDir(home), 'config.json')).tellTimeZone;
  try {
    await plan.start();
    control.setConfig('agentTower.chat.tellAntigravityYourTimeZone', false);
    const got = {};
    for (const mode of ['custom', 'essential', 'all', 'interface']) {
      control.setConfig('agentTower.tokenMode', mode);
      await plan.sync();
      got[mode] = zoneOn();
    }
    control.setConfig('agentTower.tokenMode', 'custom');
    control.setConfig('agentTower.chat.tellAntigravityYourTimeZone', true);
    await plan.sync();
    got.customOn = zoneOn();
    assert.deepEqual(got, { custom: false, essential: true, all: true, interface: false, customOn: true });
  } finally { plan.dispose(); }
});

test('outside Custom, a change of agentTower.chat.tellAntigravityYourTimeZone says once that it has no effect, with Switch to Custom', async () => {
  const { OWN_SWITCHES, KEYS } = require('../../src/host/antigravity-work-plan');
  assert.deepEqual([OWN_SWITCHES, KEYS && KEYS.timeZone], [['agentTower.chat.tellAntigravityYourTimeZone'], 'agentTower.chat.tellAntigravityYourTimeZone']);
  const { control, plan } = setUp();
  try {
    control.setConfig('agentTower.tokenMode', 'essential');
    control.state.answers.push(['tellAntigravityYourTimeZone', 'Switch to Custom']);
    control.setConfig('agentTower.chat.tellAntigravityYourTimeZone', false);
    control.setConfig('agentTower.chat.tellAntigravityYourTimeZone', true);
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(control.state.said.filter((s) => s.message.includes('has no effect until the mode is Custom')).map((s) => [s.message, s.buttons]),
      [['The token mode is Essential features, so agentTower.chat.tellAntigravityYourTimeZone has no effect until the mode is Custom.', ['Switch to Custom']]]);
    assert.deepEqual(control.state.configWrites.filter((w) => w[0] === 'agentTower.tokenMode').map((w) => w[1]), ['custom'], 'the button switches the mode to Custom');
  } finally { plan.dispose(); }
});

test('a copy a newer build put in place is left there by this window\'s passes, and the log says so once', async () => {
  const { control, home, plan, lines } = setUp();
  const source = path.join(tmp(), plugin.PLUGIN);
  fs.cpSync(plugin.SOURCE, source, { recursive: true, filter: (f) => !f.includes(`${path.sep}__pycache__`) });
  fs.appendFileSync(path.join(source, 'hooks', 'run-event.js'), '\n// a newer build\n');
  const newer = { version: '99.0.0', installed: 0, id: 'bbbbbbbbbbbb.20261220T010000000Z', root: tmp() };
  try {
    await plugin.install({ home, source, build: newer, platform: 'linux', agy: NO_AGY });
    const ino = fs.statSync(plugin.pluginDir(home)).ino;
    await plan.start();
    control.setConfig('agentTower.chat.tellAntigravityYourTimeZone', false);
    await plan.sync();
    const left = lines.filter((l) => l.includes('the copy a newer build of Agent Tower put in'));
    assert.deepEqual([fs.statSync(plugin.pluginDir(home)).ino === ino, json(path.join(plugin.pluginDir(home), plugin.MARKER)).digest === plugin.sourceDigest(source),
      left.length, /99\.0\.0, not installed by VS Code, build bbbbbbbbbbbb\.20261220T010000000Z\) is left in place$/.test(left[0] || ''), plan.planOn(true)],
    [true, true, 1, true, true]);
  } finally { plan.dispose(); }
});

/* agy 1.6.2 and later keep a plugin with hooks off until the user reviews its hooks in agy's /plugin (Antigravity's CLI
   changelog, 1.6.2). How agy records the review is not documented; what agy loads is read from `agy plugin list
   --json` (the engine's pluginReview). The engines here are made-up stand-ins. */
const AGY = Object.freeze({ id: 'antigravity', label: 'Antigravity', channels: () => [{ name: 'Stand-in', program: '/opt/agy/bin/agy', args: ['--profile', 'work'], env: { AGY_X: '1' } }],
  program: async () => '/usr/local/bin/agy' });
const marked = (home) => fs.existsSync(path.join(plugin.planDir(home), plugin.REVIEW_MARKER));
const settle = () => new Promise((r) => setImmediate(r));

test('agy keeping the plugin off, though nothing here turned it off: a row above the plan says how to review it, a notice says so once, and the plan is off until agy loads it', async () => {
  const at = {};
  const e = reviewing(at);
  const terminals = [];
  const s = setUp({ engine: () => e, engines: () => [AGY] });
  at.home = s.home;
  s.vscode.window.createTerminal = (o) => { terminals.push(o); return { show() {} }; };
  s.control.state.answers.push(['keeping the work plan plugin off', 'Open Antigravity CLI']);
  try {
    await s.plan.start();
    assert.equal(await s.plan.checkReview(), true);
    await settle();
    const row = s.plan.planNotice();
    const told = s.control.state.said.filter((x) => x.message.includes('keeping the work plan plugin off'));
    assert.deepEqual([!!row && row.title, !!row && /^Review its hook commands in agy/.test(row.description), s.plan.planOn(true), s.plan.planOn(false), plugin.held({ home: s.home }).loaded, marked(s.home), told.length,
      told.length && told[0].kind, told.length && told[0].buttons],
    ['Work plan plugin off in Antigravity', true, false, true, false, true, 1, 'warning', ['Open Antigravity CLI']]);
    for (const words of ['/plugin', 'Installed', 'agent-work-plan', 'Space', 'press y', 'Enable']) assert.ok(row.detail.includes(words), `the row's detail says ${words}: ${row.detail}`);
    assert.deepEqual(terminals.map((o) => [o.shellPath, o.shellArgs, o.env]), [['/opt/agy/bin/agy', ['--profile', 'work'], { AGY_X: '1' }]], 'Open Antigravity CLI runs agy on the first channel in a terminal');
    await s.plan.checkReview();
    await settle();
    assert.equal(s.control.state.said.filter((x) => x.message.includes('keeping the work plan plugin off')).length, 1, 'said once in the window');
    e.enabled = true;
    assert.equal(await s.plan.checkReview(), false);
    assert.deepEqual([s.plan.planNotice(), s.plan.planOn(true), plugin.held({ home: s.home }).loaded, marked(s.home)], [null, true, true, false], 'reviewed, it loads and the row goes');
  } finally { s.plan.dispose(); }
});

test('not taken as waiting for review: an agy before 1.6.2, a plugin the token mode or config.json turned off, and another copy agy lists elsewhere', async () => {
  const at = {};
  const e = reviewing(at);
  const s = setUp({ engine: () => e, engines: () => [AGY] });
  at.home = s.home;
  try {
    await s.plan.start();
    e.applies = false;
    const old = [await s.plan.checkReview(), s.plan.planNotice(), marked(s.home)];
    e.applies = true;
    e.path = path.join(tmp(), '.agents', 'plugins', 'agent-work-plan');
    const elsewhere = [await s.plan.checkReview(), s.plan.planNotice(), marked(s.home)];
    e.path = null;
    assert.equal(await s.plan.checkReview(), true, 'held for review');
    s.control.setConfig('agentTower.tokenMode', 'interface');
    await s.plan.sync();
    const calls = e.calls;
    const unloaded = [await s.plan.checkReview(), s.plan.planNotice(), marked(s.home), e.calls === calls];
    s.control.setConfig('agentTower.tokenMode', 'all');
    await s.plan.sync();
    fs.writeFileSync(plugin.configFile(s.home), JSON.stringify({ plugins: { 'agent-work-plan': { enabled: false } } }));
    const userOff = [await s.plan.checkReview(), s.plan.planNotice(), marked(s.home)];
    assert.deepEqual({ old, elsewhere, unloaded, userOff }, { old: [false, null, false], elsewhere: [false, null, false], unloaded: [false, null, false, true], userOff: [false, null, false] });
  } finally { s.plan.dispose(); }
});

test('with no engine yet nothing is said; once there is one, reading the row asks agy once, and again only while the plugin awaits a review', async () => {
  const at = {};
  const e = reviewing(at);
  let engine = null;
  const s = setUp({ engine: () => engine, engines: () => [AGY], reviewEveryMs: 0 });
  at.home = s.home;
  const asked = async () => { for (let i = 0; i < 20; i++) { s.plan.planNotice(); s.plan.planOn(true); await new Promise((r) => setTimeout(r, 5)); } return e.calls; };
  try {
    await s.plan.start();
    assert.deepEqual([s.plan.planNotice(), e.calls], [null, 0]);
    engine = e;
    e.enabled = true;
    assert.equal(await asked(), 1, 'asked once: agy loads it, so it is not asked again');
    await s.plan.sync();
    for (let i = 0; i < 100 && e.calls < 2; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(e.calls, 2, 'a pass has it asked once more');
    e.enabled = false;
    await s.plan.checkReview();
    const before = e.calls;
    assert.ok(await asked() > before + 1, 'while it awaits a review, reading the row asks again');
    assert.ok(!!s.plan.planNotice());
  } finally { s.plan.dispose(); }
});

test('a plugin that could not be put in place is said once, with the reason, and tried again by itself until it is', async () => {
  let calls = 0, fails = 2;
  const install = async (o) => {
    calls += 1;
    if (fails > 0) {
      fails -= 1;
      const dir = plugin.pluginDir(o.home);
      throw Object.assign(new Error(`EBUSY: resource busy or locked, rename '${dir}' -> '${dir}.1.made-up.old'`), { code: 'EBUSY' });
    }
    return plugin.install(o);
  };
  const s = setUp({ install, retryFirstMs: 20 });
  const told = () => s.control.state.said.filter((x) => x.message.includes('work plan plugin') && x.message.includes('EBUSY'));
  try {
    await s.plan.start();
    await settle();
    const first = told();
    assert.deepEqual([first.length, first.length && first[0].kind, plugin.status({ home: s.home }).installed], [1, 'warning', false], 'the first failure is said, as a warning');
    assert.ok(first[0].message.includes(plugin.pluginDir(s.home)), `it names the folder: ${first[0].message}`);
    assert.ok(fs.existsSync(path.join(plugin.planDir(s.home), 'config.json')), 'the rest of the pass is done all the same: the hooks\' settings are written');
    for (let i = 0; i < 200 && !plugin.status({ home: s.home }).current; i++) await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual([calls, told().length, plugin.status({ home: s.home }).current], [3, 1, true], 'tried again by itself, said no more, and in place once a try succeeds');
    assert.ok(s.lines.some((l) => /tried again in/.test(l) && l.includes('EBUSY')), s.lines.join('\n'));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(calls, 3, 'nothing is tried again once it is in place');
  } finally { s.plan.dispose(); }
});
