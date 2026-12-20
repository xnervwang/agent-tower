// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan of Antigravity conversations in a window (src/host/antigravity-work-plan.js): at activation, in a
 * trusted workspace, the plugin is installed into ~/.gemini/config/plugins and its hooks' config.json and the reader's
 * time zone are written; the token mode's Interface features turns the plugin off in its own plugin.json, and the next
 * mode turns it on again; a plugin the user turned off in Antigravity's config.json stays off. Another plugin's folder
 * of the same name is left alone.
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
const PY = async () => ({ launcher: ['python3'], executable: '/usr/bin/python3', version: '3.11' });
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };

function setUp({ trusted = true } = {}) {
  const user = tmp(), storage = tmp();
  const { vscode, control } = fake.create();
  vscode.workspace.isTrusted = trusted;
  const home = plugin.homeIn({}, user);
  const plan = createAntigravityWorkPlan({ vscode, storage, find: PY, userHome: user, platform: 'linux', machine: 'm1', zone: () => 'Europe/Paris' });
  return { vscode, control, home, plan };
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
