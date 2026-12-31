// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the work plan runs in Antigravity, as a window says it (src/host/antigravity-work-plan.js planOn, which
 * chat/index.js gives the engine sources) and as the conversation host says it (src/agent-host/checks.js, the source's
 * features): both list 'supervise' only while this build's plugin is in Antigravity, Antigravity loads it, and the
 * settings the window wrote for the hooks keep the plan on. The window's planOn without `full` follows the settings
 * alone, as Codex's does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const plugin = require('../../../src/engines/antigravity/plugin');
const { createChecks } = require('../../../src/agent-host/checks');
const { createAntigravityPlanOn, valuesIn } = require('../../../src/antigravity-plan-on');
const { createAntigravityWorkPlan } = require('../../src/host/antigravity-work-plan');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'at-host-agy-planon-')));
const PY = async () => ({ launcher: ['python3'], executable: '/usr/bin/python3', version: '3.11' });

const hostApi = () => ({ conversations: () => [], onEvent: () => ({ dispose() {} }), sourceIdOf: (e) => e, engineOfSource: (s) => s,
  record: () => null, deliver: async () => ({}) });

test('the window and the host give Antigravity the same features in each state of the plugin', async () => {
  const user = tmp(), storage = tmp();
  const { vscode, control } = fake.create();
  const home = plugin.homeIn({}, user);
  const plan = createAntigravityWorkPlan({ vscode, storage, find: PY, userHome: user, platform: 'linux', machine: 'm1', everyMs: 0 });
  /* A host started now, as one started after the window's pass would read the files. */
  const host = () => {
    const checks = createChecks(hostApi(), { engines: ['antigravity'], antigravityHome: () => home });
    try { return checks.registry.get('antigravity').features.includes('supervise'); } finally { checks.dispose(); }
  };
  const both = () => [plan.planOn(true), host()];
  try {
    const before = both();
    await plan.start();
    const installed = both();
    control.setConfig('agentTower.tokenMode', 'interface');
    await plan.sync();
    const unloaded = both();
    control.setConfig('agentTower.tokenMode', 'custom');
    control.setConfig('agentTower.chat.workPlan', false);
    await plan.sync();
    const switchedOff = [plan.planOn(false), ...both()];
    control.setConfig('agentTower.chat.workPlan', true);
    await plan.sync();
    fs.writeFileSync(plugin.configFile(home), JSON.stringify({ plugins: { 'agent-work-plan': { enabled: false } } }));
    plan.again();
    const userOff = both();
    assert.deepEqual({ before, installed, unloaded, switchedOff, userOff },
      { before: [false, false], installed: [true, true], unloaded: [false, false], switchedOff: [false, false, false], userOff: [false, false] });
  } finally { plan.dispose(); }
});

test('the host reads the settings the window wrote, and looks at the plugin again at most every everyMs', () => {
  const user = tmp();
  const home = plugin.homeIn({}, user);
  let t = 0;
  const on = createAntigravityPlanOn({ home: () => home, now: () => t, everyMs: 1000 });
  assert.deepEqual([valuesIn(home), on.on(null), on.on({ enabled: false }), on.on({ unloaded: true }), on.loaded()], [null, true, false, false, false]);
  fs.mkdirSync(plugin.pluginDir(home), { recursive: true });
  fs.writeFileSync(path.join(plugin.pluginDir(home), 'plugin.json'), '{"name":"agent-work-plan"}');
  fs.writeFileSync(path.join(plugin.pluginDir(home), plugin.MARKER), '{"by":"agent-tower"}');
  t = 500;
  const cached = on.loaded();
  t = 1500;
  assert.deepEqual([cached, on.loaded()], [false, true]);
});

test('while agy keeps the plugin off for a review of its hooks, neither the window nor the host gives Antigravity supervise; reviewed, both do', async () => {
  const user = tmp(), storage = tmp();
  const { vscode } = fake.create();
  const home = plugin.homeIn({}, user);
  /* A made-up engine as a window sees it, answering what `agy plugin list --json` says of the plugin. */
  const agy = { enabled: false, pluginReview: async () => ({ applies: true, version: '1.6.2', listed: true, enabled: agy.enabled, path: plugin.pluginDir(home), command: 'agy plugin list --json', failed: '' }) };
  const plan = createAntigravityWorkPlan({ vscode, storage, find: PY, userHome: user, platform: 'linux', machine: 'm1', everyMs: 0, engine: () => agy });
  const host = () => {
    const checks = createChecks(hostApi(), { engines: ['antigravity'], antigravityHome: () => home });
    try { return checks.registry.get('antigravity').features.includes('supervise'); } finally { checks.dispose(); }
  };
  try {
    await plan.start();
    await plan.checkReview();
    const held = [plan.planOn(true), host()];
    agy.enabled = true;
    await plan.checkReview();
    assert.deepEqual({ held, reviewed: [plan.planOn(true), host()] }, { held: [false, false], reviewed: [true, true] });
  } finally { plan.dispose(); }
});
