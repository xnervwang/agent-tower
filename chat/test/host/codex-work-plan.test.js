// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's side of the work plan plugin in Codex (src/host/codex-work-plan.js), against stand-in engine methods that
 * keep a little state of what Codex holds: what a pass does in each state of the switch record's codex part, the
 * take-over and its retry, the trust dialog, the commands, the row above the plan, and that with
 * agentTower.takeOverFromPlusExtensions off nothing is asked of Codex and no file is written. The last check runs the
 * window's own opener against the stand-in app-server (test/fake-codex-app-server.js), with no real Codex.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { createCodexWorkPlan, localOpener, KEYS, OWN_SWITCHES, COMMANDS, CONTEXT } = require('../../src/host/codex-work-plan');
const { KEYS: WORK_PLAN_KEYS } = require('../../src/host/work-plan');

const ROOT = path.join(__dirname, '..', '..', '..');
const TAKE_OVER = 'agentTower.takeOverFromPlusExtensions';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-wp-')));
const PY = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' };
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const OLD_ID = 'agent-work-plan@codex-plus';
const HOOK = (n, trustStatus = 'untrusted') => ({ key: `agent-work-plan@agent-tower:hooks/hooks.json:stop:0:${n}`, eventName: 'stop',
  command: `python3 "/x/hooks/run-event.py" "/x/data"`, trustStatus, currentHash: `sha256:${n}` });
/* The methods that change something: Codex's config.toml, its cache, the plans or a file for the hooks. */
const WRITES = new Set(['installPlugin', 'trustPluginHooks', 'setPluginLoaded', 'pluginTokenMode', 'writePluginSettings', 'writePluginTimeZone',
  'precopyLegacyPlans', 'copyLegacyPlans', 'removeLegacyPlugin', 'migratePlugin', 'uninstallPlugin']);

/* Every file under the folders, with its size and time, for telling that nothing was written. */
function files(...dirs) {
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out.push(`${p}/`); walk(p); } else { const st = fs.statSync(p); out.push(`${p} ${st.size} ${st.mtimeMs}`); }
    }
  };
  dirs.forEach(walk);
  return out.sort();
}

/*
 * Stand-ins for the Codex engine's work plan methods (src/engines/codex/plugin.js create): `st` is what Codex holds,
 * and every call is recorded with its argument. `open` counts the sessions, as each would start an app-server.
 */
function fakeEngine(codexHome) {
  const calls = [];
  const st = { registered: [OLD_ID], legacy: [], current: false, loaded: false, review: [], installFails: '', migrateFails: '', removeFails: '',
    changeOnTrust: null, python: undefined };
  const rec = (name, o) => calls.push([name, o === undefined ? {} : o]);
  const e = {
    pluginStatus: async (o) => {
      rec('pluginStatus', o);
      return { part: '', home: codexHome, installed: { current: st.current && (o.python === undefined || o.python === st.python), why: st.current ? 'python differs' : 'not installed' },
        load: st.current ? (st.loaded ? 'loaded' : 'not loaded') : 'no entry', unloadedByTokenMode: false, legacy: st.legacy.slice(), legacyRegistered: st.registered.slice(), pendingPlans: 0 };
    },
    installPlugin: async (o) => {
      rec('installPlugin', o);
      if (st.installFails) throw new Error(st.installFails);
      st.current = true; st.python = o.python; st.loaded = o.load !== false;
      return { version: '1.0.0', stage: '/stage', python: o.python ? 'python3' : 'no python', loaded: st.loaded, home: codexHome };
    },
    pluginHooks: async (o) => { rec('pluginHooks', o); return { total: 3, review: st.loaded ? st.review.slice() : [] }; },
    trustPluginHooks: async (o) => {
      rec('trustPluginHooks', o);
      if (st.changeOnTrust) { st.review = st.changeOnTrust; st.changeOnTrust = null; return { trusted: 0, changed: true, review: st.review.slice() }; }
      const n = st.review.length;
      st.review = [];
      return { trusted: n, changed: false, review: [] };
    },
    setPluginLoaded: async (o) => { rec('setPluginLoaded', o); st.loaded = !!o.enabled; return { enabled: !!o.enabled }; },
    pluginTokenMode: async (o) => { rec('pluginTokenMode', o); if (o.unload && st.loaded) { st.loaded = false; return 'unloaded'; } return 'left'; },
    writePluginSettings: async (o) => { rec('writePluginSettings', o); return true; },
    writePluginTimeZone: (o) => { rec('writePluginTimeZone', o); return true; },
    precopyLegacyPlans: (o) => { rec('precopyLegacyPlans', o); return { copied: [] }; },
    copyLegacyPlans: (o) => { rec('copyLegacyPlans', o); return { copied: [] }; },
    removeLegacyPlugin: async (o) => {
      rec('removeLegacyPlugin', o);
      if (st.removeFails) throw new Error(st.removeFails);
      st.legacy = []; st.registered = [];
      return { removed: [], said: [] };
    },
    migratePlugin: async (o) => {
      rec('migratePlugin', o);
      if (st.migrateFails) throw new Error(st.migrateFails);
      st.registered = []; st.legacy = []; st.current = true; st.loaded = true; st.python = o.python;
      return { copied: ['thread-1'], removed: { removed: [], said: [] }, installed: { version: '1.0.0', loaded: true } };
    },
    uninstallPlugin: async (o) => { rec('uninstallPlugin', o); return { kept: '' }; },
    findPluginPython: async () => { rec('findPluginPython'); return null; },
  };
  const f = { e, calls, st, opens: 0 };
  f.open = async (fn) => { f.opens++; return fn(e); };
  f.names = () => calls.map((c) => c[0]);
  f.writes = () => calls.filter((c) => WRITES.has(c[0])).map((c) => c[0]);
  return f;
}

function make({ config: cfg = { [TAKE_OVER]: true }, find = async () => PY, record } = {}) {
  const home = tmp(), codexHome = tmp(), storage = tmp();
  if (record) fs.writeFileSync(path.join(home, 'switch.json'), JSON.stringify({ format: 1, parts: { codex: { state: record, since: 1, by: 'host' } } }));
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, cfg);
  const f = fakeEngine(codexHome);
  const shown = [];
  vscode.workspace.openTextDocument = async (uri) => ({ uri });
  vscode.window.showTextDocument = async (doc) => { shown.push(doc.uri); return {}; };
  const plan = createCodexWorkPlan({ vscode, storage, open: f.open, find, home, env: { ...process.env, CODEX_HOME: codexHome },
    zone: () => 'America/Los_Angeles', log: process.env.CXW_LOG ? (l) => console.error(l) : undefined });
  const partOf = () => { const r = json(path.join(home, 'switch.json')); return r && r.parts && r.parts.codex ? r.parts.codex : null; };
  return { home, codexHome, storage, vscode, control, plan, f, partOf, shown };
}
const said = (t, text) => t.control.state.said.filter((s) => s.message.includes(text));

test('with agentTower.takeOverFromPlusExtensions off and Codex Plus\'s plugin in Codex, Codex is only looked at and no file is written, in any state of the codex part', async () => {
  const t = make({ config: {} });
  const before = files(t.home, t.codexHome, t.storage);
  await t.plan.start();
  await t.plan.sync();
  t.control.setConfig('agentTower.tokenMode', 'interface');
  t.control.setConfig(KEYS.timeZone, false);
  await t.plan.writeZone('Europe/Paris');
  await t.plan.whenIdle();
  assert.deepEqual([t.f.opens, t.f.names(), files(t.home, t.codexHome, t.storage), t.plan.planNotice(), t.control.state.context[CONTEXT]],
    [1, ['pluginStatus'], before, null, false], 'legacy: one look at what Codex holds, no write, no file, no row');
  t.f.calls.length = 0;
  t.f.opens = 0;

  for (const state of ['migrating', 'agent-tower']) {
    fs.writeFileSync(path.join(t.home, 'switch.json'), JSON.stringify({ format: 1, parts: { codex: { state, since: 1, by: 'host' } } }));
    const now = files(t.home, t.codexHome, t.storage);
    await t.plan.sync();
    for (const id of Object.values(COMMANDS)) assert.equal(await t.control.state.handlers[id](), false, `${id} refuses`);
    await t.plan.writeZone('Europe/Paris');
    await t.plan.whenIdle();
    assert.deepEqual([t.f.writes(), files(t.home, t.codexHome, t.storage), t.partOf().state], [[], now, state],
      `${state}: still no write and no file, and the record is left as it was`);
    const row = t.plan.planNotice();
    assert.deepEqual([!!row, row && row.command, row && row.arguments], [true, 'workbench.action.openSettings', [TAKE_OVER]],
      `${state}: the row above the plan says the take-over is off, and opens the setting`);
  }
  assert.ok(said(t, TAKE_OVER).length >= 3, 'each command says the setting is off');
  t.plan.dispose();
});

test('with the take-over off and nothing of Codex Plus\'s in Codex, the plugin is registered all the same, through a take-over with nothing to take', async () => {
  const t = make({ config: {} });
  t.f.st.registered = [];
  await t.plan.start();
  await t.plan.whenIdle();
  assert.deepEqual([t.partOf() && t.partOf().state, t.f.names().includes('migratePlugin'), t.f.names().includes('precopyLegacyPlans'), t.f.st.current, t.f.st.loaded],
    ['agent-tower', true, false, true, true], 'the part moves to agent-tower and the plugin is installed and loaded, with nothing copied aside');
  assert.equal(t.f.names().includes('writePluginSettings'), true, 'and what a window does for the plugin follows, config.json among it');
  t.plan.dispose();
});

test('with the take-over off, a plan folder Codex Plus left counts as its own: nothing is registered while it is there', async () => {
  const t = make({ config: {} });
  t.f.st.registered = [];
  fs.mkdirSync(path.join(t.codexHome, 'plugins', 'data', 'agent-work-plan-codex-plus'), { recursive: true });
  await t.plan.start();
  await t.plan.sync();
  await t.plan.whenIdle();
  assert.deepEqual([t.f.writes(), t.partOf(), t.f.names().filter((n) => n === 'pluginStatus').length], [[], null, 1],
    'no write and no switch record, and Codex is not asked again while that folder and config.toml stay as they are');
  t.plan.dispose();
});

test('while Codex Plus\'s plugin is registered, a pass only copies its plans aside, and starts no app-server again until config.toml changes', async () => {
  const t = make();
  fs.writeFileSync(path.join(t.codexHome, 'config.toml'), '[plugins."agent-work-plan@codex-plus"]\nenabled = true\n');
  await t.plan.start();
  assert.deepEqual([t.f.names(), t.f.writes(), t.partOf(), t.plan.planNotice(), t.control.state.context[CONTEXT]],
    [['precopyLegacyPlans', 'pluginStatus'], ['precopyLegacyPlans'], null, null, false]);
  await t.plan.sync();
  assert.deepEqual([t.f.names().length, t.f.names().slice(-1)], [3, ['precopyLegacyPlans']], 'config.toml unchanged: Codex is not asked again');
  const later = new Date(Date.now() + 5000);
  fs.writeFileSync(path.join(t.codexHome, 'config.toml'), '[plugins."agent-work-plan@codex-plus"]\nenabled = false\n');
  fs.utimesSync(path.join(t.codexHome, 'config.toml'), later, later);
  await t.plan.sync();
  assert.deepEqual(t.f.names().slice(-2), ['precopyLegacyPlans', 'pluginStatus'], 'config.toml changed: Codex is asked again');
  t.plan.dispose();
});

test('once Codex Plus\'s plugin is gone from config.toml, a pass takes the plans over and then does what a window does for the plugin', async () => {
  const t = make();
  t.f.st.registered = [];
  await t.plan.start();
  assert.deepEqual([t.partOf().state, t.partOf().by], ['agent-tower', 'host']);
  assert.deepEqual(t.f.names(), ['precopyLegacyPlans', 'pluginStatus', 'migratePlugin', 'pluginStatus', 'pluginTokenMode', 'pluginHooks',
    'writePluginSettings', 'writePluginTimeZone'], 'one session: copy aside, read, take over, then keep the plugin');
  assert.equal(t.f.opens, 1);
  const call = (name) => t.f.calls.find((c) => c[0] === name)[1];
  assert.deepEqual([call('migratePlugin').python, call('pluginTokenMode'), call('writePluginTimeZone')],
    [PY, { unload: false, python: PY }, { zone: 'America/Los_Angeles' }]);
  const s = call('writePluginSettings');
  assert.deepEqual([s.marker, s.settings.mode, s.settings.workPlan, s.settings.conversationBrief, s.settings.timeZone, s.settings.skillSearch],
    [t.storage, 'all', true, true, true, 'auto']);
  assert.deepEqual([t.plan.planNotice(), t.control.state.context[CONTEXT]], [null, true]);
  await t.plan.sync();
  assert.equal(t.f.names().filter((n) => n === 'migratePlugin').length, 1, 'a later pass does not take over again');
  t.plan.dispose();
});

test('a take-over that stops leaves the part at migrating with a row that retries it, and the next pass finishes it; Interface unloads the plugin first', async () => {
  const t = make({ config: { [TAKE_OVER]: true, 'agentTower.tokenMode': 'interface' } });
  t.f.st.registered = [];
  t.f.st.migrateFails = 'Codex Plus\'s plan directory has newer plans';
  await t.plan.start();
  const row = t.plan.planNotice();
  assert.deepEqual([t.partOf().state, !!row, row && row.command, /newer plans/.test(row && row.detail)], ['migrating', true, COMMANDS.install, true]);
  assert.deepEqual(t.f.writes(), ['precopyLegacyPlans', 'migratePlugin'], 'nothing after the step that failed');
  t.f.st.migrateFails = '';
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  assert.equal(t.partOf().state, 'agent-tower');
  const after = t.f.names().slice(t.f.names().lastIndexOf('migratePlugin'));
  assert.deepEqual(after.slice(0, 2), ['migratePlugin', 'pluginTokenMode'], 'in Interface the plugin is unloaded before the part moves on');
  assert.deepEqual(t.f.calls.find((c) => c[0] === 'pluginTokenMode')[1].unload, true);
  assert.equal(t.plan.planNotice(), null);
  t.plan.dispose();
});

test('with the part at agent-tower, a pass removes what is left of Codex Plus\'s plugin, installs a copy that is not this one, and says what failed', async () => {
  const t = make({ record: 'agent-tower' });
  t.f.st.legacy = ['config.toml still lists the codex-plus marketplace'];
  t.f.st.removeFails = 'config.toml still lists the codex-plus marketplace';
  t.f.st.installFails = 'Codex\'s cache does not hold this copy of the plugin (files differ)';
  t.control.state.extensions.set('xnervwang.codex-plus', {});
  await t.plan.start();
  assert.deepEqual(t.f.names().slice(0, 4), ['pluginStatus', 'copyLegacyPlans', 'removeLegacyPlugin', 'installPlugin']);
  assert.deepEqual(t.f.calls.find((c) => c[0] === 'installPlugin')[1], { load: 'keep', python: PY });
  let row = t.plan.planNotice();
  assert.deepEqual([row.command, /files differ/.test(row.detail)], [COMMANDS.install, true], 'the failed install comes first');
  t.f.st.installFails = '';
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  assert.deepEqual(t.f.calls.filter((c) => c[0] === 'installPlugin').pop()[1].load, true, 'the command loads the plugin');
  row = t.plan.planNotice();
  assert.deepEqual([row.command, /codex-plus marketplace/.test(row.detail), /Codex Plus is still installed/.test(row.detail)], [COMMANDS.install, true, true],
    'then Codex Plus\'s plugin that could not be removed');
  t.f.st.removeFails = '';
  await t.plan.sync();
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  assert.equal(t.plan.planNotice(), null);
  t.plan.dispose();
});

test('hooks waiting for trust are offered once; only what the user was shown is trusted, and a list that changed is shown again', async () => {
  const t = make({ record: 'agent-tower' });
  t.f.st.review = [HOOK(0), HOOK(1, 'modified')];
  t.f.st.changeOnTrust = [HOOK(0), HOOK(1, 'modified'), HOOK(2)];
  t.control.state.answers.push(['Trust the work plan hooks in Codex?', 'Trust Them']);
  await t.plan.start();
  await t.plan.whenIdle();
  const asks = said(t, 'Trust the work plan hooks in Codex?');
  const trusts = t.f.calls.filter((c) => c[0] === 'trustPluginHooks').map((c) => c[1].shown.map((h) => h.key));
  assert.deepEqual([asks.length, trusts.length, trusts[0].length, trusts[1].length], [2, 2, 2, 3], 'asked again for the list that changed');
  assert.deepEqual(t.f.calls.filter((c) => c[0] === 'trustPluginHooks')[0][1].shown[0], { key: HOOK(0).key, currentHash: HOOK(0).currentHash });
  assert.equal(t.plan.planNotice(), null);

  t.f.st.review = [HOOK(5)];
  t.control.state.answers.length = 0;
  await t.plan.sync({ again: true });
  await t.plan.whenIdle();
  assert.deepEqual([t.plan.planNotice().command, said(t, 'Trust the work plan hooks in Codex?').length], [COMMANDS.trust, 3], 'declined: the row offers it');
  await t.plan.sync({ again: true });
  await t.plan.whenIdle();
  assert.equal(said(t, 'Trust the work plan hooks in Codex?').length, 3, 'the same list is not offered twice in a window');
  t.control.state.answers.push(['Trust the work plan hooks in Codex?', 'Show the Hooks'], ['listed in', 'Trust Them']);
  await t.control.state.handlers[COMMANDS.trust]();
  await t.plan.whenIdle();
  assert.deepEqual([t.shown.length, t.f.st.review, t.plan.planNotice()], [1, [], null], 'the command shows the hooks and trusts them');
  await t.control.state.handlers[COMMANDS.trust]();
  assert.ok(said(t, 'trusted already').length === 1, 'with none waiting it says so');
  t.plan.dispose();
});

test('the token mode and the chat\'s own settings decide config.json, Interface unloads the plugin, and Stop Loading leaves it unloaded', async () => {
  const t = make({ record: 'agent-tower' });
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  await t.plan.start();
  assert.ok(!t.f.names().includes('installPlugin'), 'the copy in Codex is this one');
  const last = () => t.f.calls.filter((c) => c[0] === 'writePluginSettings').pop()[1].settings;
  t.control.setConfig('agentTower.tokenMode', 'custom');
  t.control.setConfig(KEYS.conversationBrief, false);
  await t.plan.whenIdle();
  assert.deepEqual([last().mode, last().conversationBrief, KEYS.timeZone], ['custom', false, 'agentTower.chat.tellCodexYourTimeZone']);
  t.control.setConfig('agentTower.tokenMode', 'interface');
  await t.plan.whenIdle();
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'pluginTokenMode').pop()[1].unload, t.f.st.loaded, last().mode], [true, false, 'interface']);
  t.control.setConfig('agentTower.tokenMode', 'all');
  await t.plan.whenIdle();
  assert.equal(t.f.calls.filter((c) => c[0] === 'pluginTokenMode').pop()[1].unload, false);
  t.f.st.loaded = true;
  assert.equal(await t.control.state.handlers[COMMANDS.stop](), true);
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'setPluginLoaded').pop()[1], t.f.st.loaded], [{ enabled: false }, false]);
  t.plan.dispose();
});

test('outside Custom, a switch only Codex conversations have says once that it has no effect, with Switch to Custom; the shared ones are left to the OpenCode work plan', async () => {
  assert.deepEqual(OWN_SWITCHES, ['agentTower.chat.tellCodexYourTimeZone', 'agentTower.chat.codex.wakeUps', 'agentTower.chat.codex.detachedEndNotices']);
  assert.deepEqual(OWN_SWITCHES.filter((k) => Object.values(WORK_PLAN_KEYS).includes(k)), [], 'none of them is one src/host/work-plan.js tells about');
  const t = make({ config: { [TAKE_OVER]: true, 'agentTower.tokenMode': 'essential' } });
  t.control.state.answers.push(['agentTower.chat.codex.detachedEndNotices', 'Switch to Custom']);
  for (const key of [...OWN_SWITCHES, KEYS.workPlan, KEYS.conversationBrief]) { t.control.setConfig(key, false); t.control.setConfig(key, true); }
  await new Promise((r) => setImmediate(r));
  await t.plan.whenIdle();
  assert.deepEqual(said(t, 'has no effect until the mode is Custom').map((s) => [s.message, s.buttons]),
    OWN_SWITCHES.map((k) => [`Agent Tower: the token mode is Essential features, so ${k} has no effect until the mode is Custom.`, ['Switch to Custom']]));
  assert.deepEqual(t.control.state.configWrites.filter((w) => w[0] === 'agentTower.tokenMode').map((w) => w[1]), ['custom'], 'the button switches the mode to Custom');
  t.plan.dispose();
});

test('with no Python the plugin goes in without its hooks and the row offers Python; the first pass after one turns up installs it with them', async () => {
  let python = null;
  const t = make({ record: 'agent-tower', find: async () => python });
  await t.plan.start();
  assert.deepEqual([t.f.calls.find((c) => c[0] === 'installPlugin')[1].python, /Python/.test(t.plan.planNotice().title)], [null, true]);
  python = PY;
  await t.plan.sync({ again: true });
  assert.deepEqual([t.plan.python, t.f.calls.filter((c) => c[0] === 'installPlugin').pop()[1].python, t.plan.planNotice()], [PY, PY, null]);
  t.plan.dispose();
});

test('the commands refuse while Codex Plus keeps the plugin, and nothing runs in Restricted Mode until the workspace is trusted', async () => {
  const t = make();
  t.f.st.registered = [];
  t.vscode.workspace.isTrusted = false;
  await t.plan.start();
  assert.deepEqual([t.f.opens, t.partOf()], [0, null]);
  t.control.grantTrust();
  await new Promise((r) => setTimeout(r, 50));
  await t.plan.whenIdle();
  assert.equal(t.partOf().state, 'agent-tower');

  const u = make();
  for (const id of Object.values(COMMANDS)) assert.equal(await u.control.state.handlers[id](), false);
  assert.deepEqual([u.f.writes(), said(u, 'Codex Plus still looks after').length], [[], 3]);
  t.plan.dispose();
  u.plan.dispose();
});

test('the take-over command takes Codex Plus\'s plugin over while it is still registered, and only with the take-over on', async () => {
  const off = make({ config: {} });
  const before = files(off.home, off.codexHome, off.storage);
  const refused = await off.plan.takeOver();
  assert.deepEqual([refused.ok, /takeOverFromPlusExtensions is off/.test(refused.said), off.f.calls, files(off.home, off.codexHome, off.storage)],
    [false, true, [], before]);
  const t = make();
  const r = await t.plan.takeOver();
  assert.deepEqual([r, t.partOf().state, t.partOf().by], [{ ok: true, state: 'agent-tower' }, 'agent-tower', 'take-over']);
  assert.deepEqual(t.f.names().slice(0, 3), ['precopyLegacyPlans', 'migratePlugin', 'pluginStatus'], 'Codex Plus\'s registration does not hold it back');
  off.plan.dispose();
  t.plan.dispose();
});

test('the window\'s opener runs the engine\'s methods against one app-server per session, and says which of Codex Plus\'s plugins config.toml has', async () => {
  const home = tmp(), codexHome = tmp();
  const fakeServer = path.join(ROOT, 'test', 'fake-codex-app-server.js');
  const extra = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
  fs.writeFileSync(path.join(codexHome, 'config.toml'), '[plugins."agent-work-plan@codex-plus"]\nenabled = true\n');
  const started = [];
  const { startAppServer } = require('../../../src/engines/codex/app-server');
  const open = localOpener({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: codexHome } }],
    env: process.env, home, start: async (launch, opts) => { const h = await startAppServer(launch, opts); started.push(h); return h; } });
  const r = await open(async (e) => {
    const copied = e.precopyLegacyPlans();
    const before = started.length;
    const st = await e.pluginStatus({ python: null });
    const hooks = await e.pluginHooks({ cwds: [] });
    return { copied: copied.copied, before, st, hooks, after: started.length };
  });
  assert.deepEqual([r.copied, r.before, r.after, r.st.legacyRegistered, r.st.home, r.st.part, r.hooks.review], [[], 0, 1, [OLD_ID], codexHome, 'legacy', []],
    'a method that needs no app-server starts none, and the session starts one for the rest');
  assert.ok(started[0].exited, 'the app-server is stopped when the session ends');
});

test('agentTower.chat.replyImages goes with the settings config.json is written from, and the engine writes it outside Interface', async () => {
  const t = make({ record: 'agent-tower' });
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  await t.plan.start();
  const last = () => t.f.calls.filter((c) => c[0] === 'writePluginSettings').pop()[1].settings;
  assert.equal(last().replyImages, true);
  t.control.setConfig('agentTower.chat.replyImages', false);
  await t.plan.whenIdle();
  assert.equal(last().replyImages, false, 'a change writes it again');
  t.plan.dispose();
  const { settingsValues } = require('../../../src/engines/codex/plugin');
  assert.deepEqual([settingsValues({}).replyImages, settingsValues({ replyImages: false }).replyImages, settingsValues({ mode: 'interface', replyImages: true }).replyImages],
    [true, false, false]);
});

test('Show Status lines: who looks after the plugin, what to fix first, the Python for the hooks and the plans folder', async () => {
  const t = make({ record: 'agent-tower' });
  assert.deepEqual(t.plan.statusLines({ planDir: '/plans' }).slice(2), ['Codex work plan, Python for the hooks: not looked for yet', 'Codex plans: /plans'],
    'before the first look for Python, it says so');
  await t.plan.start();
  await t.plan.whenIdle();
  const lines = t.plan.statusLines({ planDir: '/plans' });
  assert.equal(lines[0], 'Codex work plan: Agent Tower looks after the plugin');
  assert.match(lines[1], /^Codex work plan, to fix first: /);
  assert.equal(lines[2], `Codex work plan, Python for the hooks: ${PY.version} as ${PY.launcher.join(' ')} (${PY.executable})`);
  assert.equal(lines[3], 'Codex plans: /plans');
  t.plan.dispose();
  const none = make({ record: 'agent-tower', find: async () => null });
  await none.plan.start();
  await none.plan.whenIdle();
  const n = none.plan.statusLines();
  assert.match(n[1], /^Codex work plan, to fix first: Work plans need Python 3\. /, 'the missing Python is what to fix first');
  assert.match(n[2], /^Codex work plan, Python for the hooks: none found, tried \S/);
  assert.equal(n.length, 3, 'without a plans folder there is no line for it');
  none.plan.dispose();
  const off = make({ config: {}, record: 'legacy' });
  assert.equal(off.plan.statusLines()[0], 'Codex work plan: Codex Plus looks after the plugin (the switch record gives it the codex part); '
    + 'agentTower.takeOverFromPlusExtensions is off, so nothing Codex Plus left in Codex is changed');
  off.plan.dispose();
});

test('the plan offer\'s limits are among the settings config.json is written from', () => {
  const t = make({ record: 'agent-tower', config: { [TAKE_OVER]: true, 'agentTower.chat.workPlanOfferMinTurns': 5, 'agentTower.chat.workPlanQuietWhenReplyMatches': 'QUIET' } });
  const s = t.plan.settings();
  assert.deepEqual([s.offerMinTurns, s.offerMinToolCalls, s.quietWhenReplyMatches], [5, 25, 'QUIET']);
  t.plan.dispose();
});
