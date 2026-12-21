// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the conversation host lists 'supervise' for Codex and Antigravity (src/agent-host/checks.js): from the copy of
 * the build the host runs from (src/agent-host/install.js), which holds none of the plugin's own files, and from the
 * folder the agent's program uses on each channel, the machine's and those of the conversations the host has open, as
 * that channel's variables set it. This process's home is a folder of the test's own, so that the real one is never read.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `at-host-homes-${name}-`)));
const own = tmp('own');
process.env.HOME = own;
process.env.USERPROFILE = own;

const ROOT = path.join(__dirname, '..', '..', '..');
const plugin = require(path.join(ROOT, 'src', 'engines', 'antigravity', 'plugin'));
const names = require(path.join(ROOT, 'src', 'engines', 'codex', 'plugin-names'));
const { createChecks } = require(path.join(ROOT, 'src', 'agent-host', 'checks'));
const PY = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.11' };

/* The plugin installed and loaded in Antigravity folder `home`, as a window's pass leaves it. */
async function installed(home) {
  await plugin.install({ home, python: PY, platform: 'linux', machine: 'm1', load: true });
  return home;
}
/* A version of the work plan plugin in Codex's plugin cache under CODEX_HOME `home`, as an install leaves it. */
function codexInstalled(home) {
  fs.mkdirSync(path.join(names.cacheDir(home), '1.0.0', '.codex-plugin'), { recursive: true });
  return home;
}

/* The host's module API with the open conversations `open` ([{ id, engine }]) and the channels' environments: `machine`
   for the machine's, `of[id]` for each open conversation's. */
function hostApi({ machine = [{}], of = {}, open = [] } = {}) {
  return {
    conversations: () => open, onEvent: () => ({ dispose() {} }), sourceIdOf: (e) => e, engineOfSource: (s) => s, record: () => null, deliver: async () => ({}),
    engineEnv: (engine, id) => (of[id] || machine)[0],
    engineEnvs: (engine, id) => (id && of[id]) || machine,
  };
}
const supervises = (create, api, engine, opts = {}) => {
  const checks = create(api, { engines: [engine], ...opts });
  try { return checks.registry.get(engine).features.includes('supervise'); } finally { checks.dispose(); }
};

test("the conversation host's own copy of the build lists 'supervise' for Antigravity while the plugin runs", async () => {
  const home = await installed(path.join(tmp('copy'), '.gemini'));
  const { install } = require(path.join(ROOT, 'src', 'agent-host', 'install'));
  const copy = install({ root: ROOT, hostDir: tmp('host') });
  assert.equal(fs.existsSync(path.join(copy.dir, 'chat', 'antigravity-plugin')), false, "the host's copy has none of the plugin's own files");
  const fromCopy = require(path.join(copy.dir, 'src', 'agent-host', 'checks'));
  assert.deepEqual([supervises(createChecks, hostApi(), 'antigravity', { antigravityHome: () => home }),
    supervises(fromCopy.createChecks, hostApi(), 'antigravity', { antigravityHome: () => home })], [true, true]);
});

test('agy uses the home folder its channel names: USERPROFILE on Windows, HOME elsewhere, else the account home', () => {
  const env = { USERPROFILE: 'C:\\Users\\tester\\isolated', HOME: '/home/tester/isolated' };
  assert.deepEqual([
    plugin.programHome(env, { platform: 'win32', userHome: 'C:\\Users\\tester' }),
    plugin.programHome(env, { platform: 'linux', userHome: '/home/tester' }),
    plugin.programHome(env, { platform: 'darwin', userHome: '/Users/tester' }),
    plugin.programHome({}, { platform: 'win32', userHome: 'C:\\Users\\tester' }),
    plugin.programHome({ HOME: '' }, { platform: 'linux', userHome: '/home/tester' }),
  ], [
    path.join('C:\\Users\\tester\\isolated', '.gemini'), path.join('/home/tester/isolated', '.gemini'), path.join('/home/tester/isolated', '.gemini'),
    path.join('C:\\Users\\tester', '.gemini'), path.join('/home/tester', '.gemini'),
  ]);
});

test("the host looks for Antigravity's plugin in the home folder of the channel agy runs on, not in its own", async () => {
  const channel = tmp('channel');
  await installed(path.join(channel, '.gemini'));
  const bare = tmp('bare');
  await installed(path.join(own, '.gemini'));
  assert.deepEqual([supervises(createChecks, hostApi({ machine: [{ HOME: channel, USERPROFILE: channel }] }), 'antigravity'),
    supervises(createChecks, hostApi({ machine: [{ HOME: bare, USERPROFILE: bare }] }), 'antigravity')], [true, false],
  'the plugin in the channel\'s folder counts; the one in the host\'s own home does not, for a channel agy runs with another');
});

test("an open conversation's own channel counts, as one a window's workspace settings give", async () => {
  const machine = tmp('machine');
  const window = tmp('window');
  await installed(path.join(window, '.gemini'));
  const id = '00000000-0000-4000-8000-000000000071';
  const api = (open) => hostApi({ machine: [{ HOME: machine, USERPROFILE: machine }], of: { [id]: [{ HOME: window, USERPROFILE: window }] }, open });
  assert.deepEqual([supervises(createChecks, api([]), 'antigravity'), supervises(createChecks, api([{ id, engine: 'antigravity' }]), 'antigravity')], [false, true]);
});

test("Codex's 'supervise' follows CODEX_HOME on each channel, and on the channel of each open conversation", () => {
  const first = tmp('codex-first');
  const second = codexInstalled(tmp('codex-second'));
  const window = codexInstalled(tmp('codex-window'));
  const id = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a71';
  assert.deepEqual([
    supervises(createChecks, hostApi({ machine: [{ CODEX_HOME: first }] }), 'codex'),
    supervises(createChecks, hostApi({ machine: [{ CODEX_HOME: first }, { CODEX_HOME: second }] }), 'codex'),
    supervises(createChecks, hostApi({ machine: [{ CODEX_HOME: first }], of: { [id]: [{ CODEX_HOME: window }] }, open: [{ id, engine: 'codex' }] }), 'codex'),
  ], [false, true, true]);
});
