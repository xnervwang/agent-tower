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

function setUp({ trusted = true } = {}) {
  const user = tmp(), storage = tmp();
  const { vscode, control } = fake.create();
  vscode.workspace.isTrusted = trusted;
  const home = plugin.homeIn({}, user);
  const lines = [];
  const plan = createAntigravityWorkPlan({ vscode, storage, userHome: user, platform: 'linux', agy: NO_AGY, zone: () => 'Europe/Paris', log: (l) => lines.push(l) });
  return { vscode, control, home, plan, lines };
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
