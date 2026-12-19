// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Windows of two builds of Agent Tower on one Codex home (src/host/codex-work-plan.js with
 * src/engines/codex/plugin.js), each through the window's own opener against the stand-in app-server
 * (test/fake-codex-app-server.js) with the plugin tree its build carries: an older build leaves the copy a newer build
 * installed; a build that notes nothing about itself, as the builds before the note do, puts its copy back whenever it
 * finds another, and a newer window then leaves that copy for a while rather than taking turns with it at each look,
 * and installs its own again once the wait is over.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { createCodexWorkPlan, localOpener, COMMANDS } = require('../../src/host/codex-work-plan');
const plugin = require('../../../src/engines/codex/plugin');
const names = require('../../../src/engines/codex/plugin-names');
const { PY } = require('./fake-codex-engine');

const ROOT = path.join(__dirname, '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
const OLD = Object.freeze({ version: '1.1.0', installed: 1000 });
const NEW = Object.freeze({ version: '1.3.0', installed: 2000 });
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-builds-')));
/* The build the staged marketplace says staged it (plugin.js STAGED_BY), or null. */
const stamp = (r) => { try { return JSON.parse(fs.readFileSync(path.join(r.stage, '.staged-by.json'), 'utf8')); } catch (_) { return null; } };

/* The plugin this extension carries, with one line more in a hook script: another build's copy, of another digest. */
function treeOf(dir) {
  fs.cpSync(plugin.SOURCE, dir, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
  fs.appendFileSync(path.join(dir, 'agent-work-plan', 'hooks', 'run-event.py'), '\n# another build\n');
  return dir;
}

/* One home folder, Codex home and global storage for every window, as on one machine. */
function room() {
  const base = tmp();
  const r = { home: path.join(base, 'tower'), codexHome: path.join(base, 'codex'), storage: path.join(base, 'storage'), oldTree: treeOf(path.join(base, 'old')) };
  fs.mkdirSync(r.codexHome);
  r.stage = names.stageDir(r.home);
  r.channels = () => [{ name: 'Test', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: EXTRA, CODEX_HOME: r.codexHome } }];
  r.version = plugin.pluginVersion(plugin.SOURCE);
  r.held = () => plugin.installedDigest(r.codexHome, r.version);
  r.ours = plugin.sourceDigest(plugin.SOURCE);
  r.theirs = plugin.sourceDigest(r.oldTree);
  return r;
}

/* A window of `build` carrying `tree`, given to each engine method as each build's engine has its own. Its passes run
   when the check calls sync(), as its watch on config.toml would start them; the watch and the ten-minute pass are
   left far off. */
function windowOf(r, { tree = plugin.SOURCE, build, backOffMs } = {}) {
  const { vscode, control } = fake.create();
  const lines = [];
  const base = localOpener({ channels: r.channels, env: process.env, storage: r.storage, home: r.home });
  const open = (fn) => base((e) => fn(Object.fromEntries(Object.entries(e).map(([k, m]) => [k, (o = {}) => m({ ...o, source: tree, build })]))));
  const plan = createCodexWorkPlan({ vscode, storage: r.storage, home: r.home, find: async () => PY, env: { ...process.env, CODEX_HOME: r.codexHome },
    zone: () => 'America/Los_Angeles', channels: r.channels, open, source: tree, build, log: (l) => lines.push(l), watchMs: 3600e3, everyMs: 3600e3,
    ...(backOffMs ? { backOffMs } : {}) });
  return { plan, control, lines, installs: () => lines.filter((l) => / installed the plugin /.test(l)).length,
    waits: () => lines.filter((l) => /put its copy of the plugin back/.test(l)) };
}

/* What a build from before builds noted themselves does once it finds Codex's copy is not its own: it stages the tree
   it carries, noting nothing, and has Codex install it. */
async function olderPutsBack(r) {
  const manifest = plugin.stageMarketplace(r.stage, { source: r.oldTree, python: PY });
  await plugin.withAppServer({ program: process.execPath, args: [FAKE], env: { ...process.env, FAKE_CODEX_EXTRA: EXTRA }, home: r.codexHome },
    (s) => s.request('plugin/install', { marketplacePath: manifest, pluginName: names.PLUGIN }));
}

async function until(fn, ms = 10000) {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) return false;
    await new Promise((res) => setTimeout(res, 25));
  }
  return true;
}

test('a window of an older build leaves the copy a newer build installed, the Install command too, and says so once', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW });
  await newer.plan.sync();
  assert.equal(r.held(), r.ours, 'the newer window installs its copy');
  const older = windowOf(r, { tree: r.oldTree, build: OLD });
  await older.plan.sync();
  await older.plan.sync();
  assert.deepEqual([r.held(), older.installs()], [r.ours, 0], 'the older window leaves it at each look');
  await older.control.state.handlers[COMMANDS.install]();
  assert.equal(r.held(), r.ours, 'and so does its Install command');
  assert.deepEqual(stamp(r), NEW, 'the staged marketplace still says the newer build staged it');
  assert.equal(older.lines.filter((l) => /the copy a newer build of Agent Tower installed \(1\.3\.0, installed /.test(l)).length, 1, 'said once');
  assert.equal(newer.installs(), 1);
  older.plan.dispose();
  newer.plan.dispose();
});

test('a newer window leaves the copy a build that notes nothing put back, and installs nothing at each look while it waits', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [60e3] });
  await newer.plan.sync();
  assert.equal(r.held(), r.ours);
  const noted = stamp(r);
  await olderPutsBack(r);
  assert.equal(r.held(), r.theirs, 'the earlier build put its copy back');
  for (let i = 0; i < 5; i++) await newer.plan.sync();
  assert.deepEqual([r.held(), newer.installs()], [r.theirs, 1], 'five looks later the window has not installed its copy again');
  assert.deepEqual([noted, stamp(r)], [NEW, null], 'the newer window noted its build; the earlier one noted nothing');
  assert.equal(newer.waits().length, 1, 'why it waits is said once');
  assert.match(newer.waits()[0], /that copy is left there until \d{4}-\d\d-\d\dT/);
  newer.plan.dispose();
});

test('once the wait is over the newer window installs its copy again and keeps it while nothing puts the other back; put back again, it waits longer', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [300, 3000] });
  await newer.plan.sync();
  await olderPutsBack(r);
  await newer.plan.sync();
  assert.deepEqual([r.held(), newer.installs(), newer.waits().length], [r.theirs, 1, 1], 'it waits');
  assert.equal(await until(() => newer.installs() === 2), true, 'and installs its copy again once the wait is over');
  await newer.plan.whenIdle();
  assert.deepEqual([r.held(), stamp(r)], [r.ours, NEW]);
  await newer.plan.sync();
  await newer.plan.sync();
  assert.equal(newer.installs(), 2, 'its copy stays, and it is not installed again');
  await olderPutsBack(r);
  await newer.plan.sync();
  const line = newer.waits()[1] || '';
  const at = Date.parse((/until (\S+) rather/.exec(line) || [])[1]);
  assert.equal(at - Date.now() > 1000, true, `put back again within seconds, the next wait is the longer one: ${line}`);
  assert.deepEqual([r.held(), newer.installs()], [r.theirs, 2]);
  newer.plan.dispose();
});

test('with one build, a copy an earlier build left is replaced at once, and the copy is installed once however many windows look', async () => {
  const r = room();
  await olderPutsBack(r);
  const one = windowOf(r, { build: NEW });
  const two = windowOf(r, { build: NEW });
  await one.plan.sync();
  await two.plan.sync();
  await one.plan.sync();
  await two.plan.sync();
  assert.deepEqual([r.held(), one.installs() + two.installs(), one.waits().length + two.waits().length], [r.ours, 1, 0],
    'no window of this build waited for the copy a build no longer running left behind');
  one.plan.dispose();
  two.plan.dispose();
});
