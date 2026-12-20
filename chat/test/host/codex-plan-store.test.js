// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a work plan pass in Codex keeps for the next window load (src/host/codex-plan-store.js, taken up by
 * src/host/codex-work-plan.js): a window loaded again with nothing changed starts no app-server and shows what a pass
 * that looked at Codex shows; a change to anything the findings rest on, a pass that failed or saw something change,
 * and every command have Codex looked at again. Each window is a new editor on the same folders and the same stand-in
 * Codex (fake-codex-engine.js), whose sessions it counts. The last check runs the window's own opener against the
 * stand-in app-server (test/fake-codex-app-server.js) and counts the app-servers it starts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { fakeEngine, PY, OTHER_ID, HOOK } = require('./fake-codex-engine');
const { createCodexWorkPlan, COMMANDS, CONTEXT } = require('../../src/host/codex-work-plan');
const { STORE_FILE, MAX_AGE_MS, FORMAT, createStore } = require('../../src/host/codex-plan-store');
const names = require('../../../src/engines/codex/plugin-names');
const plugin = require('../../../src/engines/codex/plugin');
const hookSettings = require('../../src/shared/hook-settings');
const pythons = require('../../src/claude-workplan/pythons');

const ROOT = path.join(__dirname, '..', '..', '..');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-keep-')));
const TRUST_ASK = 'Trust the work plan hooks in Codex?';
/* Times of a minute and of two minutes ago: what is there before a check is dated OLD, and what a check changes CHANGED,
   so that every change has a time of its own and none is so recent that the findings would not be kept
   (codex-plan-store.js SETTLE_MS). */
const OLD = new Date(Date.now() - 120000);
const CHANGED = new Date(Date.now() - 60000);
const dated = (p, at) => fs.utimesSync(p, at, at);
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); dated(p, CHANGED); };
/* Dates `dir` and everything under it OLD. */
function age(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) age(path.join(dir, e.name)); else if (e.isFile()) dated(path.join(dir, e.name), OLD);
  dated(dir, OLD);
}

/* The folders and the Codex windows of one machine share; `program` stands for the codex program of the channel. */
function machine(set = () => {}) {
  const m = { home: tmp(), codexHome: tmp(), storage: tmp(), program: path.join(tmp(), 'codex') };
  fs.writeFileSync(m.program, '#!/bin/sh\n');
  /* As an installed plugin has it: the plugin's data folder is there. */
  fs.mkdirSync(names.planDir(m.codexHome), { recursive: true });
  age(m.codexHome);
  dated(m.program, OLD);
  m.f = fakeEngine(m.codexHome);
  m.f.st.current = true; m.f.st.python = PY; m.f.st.loaded = true;
  set(m.f.st);
  return m;
}
const storeOf = (m) => path.join(m.storage, STORE_FILE);

/* A window loaded on machine `m`, its pass done. `opens` counts its sessions, each of which would start an app-server. */
async function load(m, { config = {}, find = async () => PY, zone = 'America/Los_Angeles', folders = [], extensions = null, channel = {}, source, answers = [] } = {}) {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  control.state.answers.push(...answers);
  vscode.workspace.workspaceFolders = folders.map((f) => ({ uri: vscode.Uri.file(f) }));
  if (extensions) vscode.extensions.all = extensions.map((id) => ({ id }));
  vscode.window.setStatusBarMessage = () => ({ dispose() {} });
  const w = { vscode, control, opens: 0, lines: [] };
  w.plan = createCodexWorkPlan({ vscode, storage: m.storage, home: m.home, find, env: { ...process.env, CODEX_HOME: m.codexHome }, zone: () => zone,
    channels: () => [{ name: 'Codex', program: m.program, args: [], env: {}, ...channel }], log: (l) => w.lines.push(l),
    open: async (fn) => { w.opens++; return m.f.open(fn); }, ...(source ? { source } : {}) });
  await w.plan.start();
  await w.plan.whenIdle();
  return w;
}
/* What the window shows once its pass is done: the row above the plan, where the plans are read from, Show Status,
   the Python, whether the commands are offered, and any dialog or notification asking for trust (a pass shows none). */
async function shown(w) {
  return { notice: w.plan.planNotice(), from: w.plan.plansFrom(), status: await w.plan.statusLines({ planDir: '/plans' }), python: w.plan.python,
    context: w.control.state.context[CONTEXT], asks: w.control.state.said.filter((s) => s.message.includes(TRUST_ASK)).map((s) => !!(s.options && s.options.modal)) };
}

test('a window loaded again with nothing changed starts no app-server, and shows what a pass that looks at Codex shows', async () => {
  const cases = {
    'hooks waiting for trust': { set: (st) => { st.review = [HOOK(0), HOOK(1, 'modified')]; } },
    'every hook trusted': {},
    'no Python': { set: (st) => { st.python = null; }, opts: { find: async () => null } },
    'Interface features': { opts: { config: { 'agentTower.tokenMode': 'interface' } } },
    'the work plan off in Custom': { opts: { config: { 'agentTower.tokenMode': 'custom', 'agentTower.chat.workPlan': false } } },
    'another copy loaded instead of this one': { set: (st) => { st.current = false; st.loaded = false; st.others = [OTHER_ID]; } },
    'another copy loaded beside this one': { set: (st) => { st.others = [OTHER_ID]; st.review = [HOOK(0)]; } },
  };
  for (const [name, { set, opts = {} }] of Object.entries(cases)) {
    const m = machine(set);
    const first = await load(m, opts);
    const again = await load(m, opts);
    fs.rmSync(storeOf(m), { force: true });
    const looked = await load(m, opts);
    assert.deepEqual([first.opens, again.opens, looked.opens], [1, 0, 1], `${name}: the first load and the one with nothing kept look at Codex, the one between does not`);
    assert.deepEqual(await shown(again), await shown(looked), `${name}: what is taken up shows as a look at Codex shows it`);
    assert.ok(again.lines.some((l) => /what it found stands and Codex is not started/.test(l)), `${name}: the log says the findings were taken up`);
    for (const w of [first, again, looked]) w.plan.dispose();
  }
});

test('a change to anything the kept findings rest on has the next window look at Codex again', async () => {
  const editors = tmp();
  dated(editors, OLD);
  const was = process.env.VSCODE_EXTENSIONS;
  process.env.VSCODE_EXTENSIONS = editors;
  const tree = tmp();
  fs.cpSync(plugin.SOURCE, tree, { recursive: true });
  const data = (m) => names.planDir(m.codexHome);
  const changes = {
    'config.toml': { change: (m) => write(path.join(m.codexHome, 'config.toml'), '[plugins."agent-work-plan@agent-tower"]\nenabled = true\n'), why: 'files.config' },
    'Codex\'s copy of the plugin': { change: (m) => write(path.join(names.cacheDir(m.codexHome), '1.0.0', 'hooks', 'hooks.json'), '{}'), why: 'files.codexCopy' },
    'the staged marketplace': { change: (m) => write(path.join(names.stageDir(m.home), '.agents', 'plugins', 'marketplace.json'), '{}'), why: 'files.stage' },
    'config.json, written by another window': { change: (m) => write(path.join(data(m), 'config.json'), '{}'), why: 'files.settings' },
    'this machine\'s time zone file': { change: (m) => write(hookSettings.zoneFile(data(m), pythons.machineName()), '{}'), why: 'files.zone' },
    'the token mode\'s marker': { change: (m) => write(path.join(data(m), plugin.UNLOADED_MARKER), 'x'), why: 'files.unloaded' },
    'the machines\' Python files': { change: (m) => write(path.join(data(m), 'pythons', 'other-machine'), 'python3\n'), why: 'files.pythons' },
    'another copy\'s data folder': { change: (m) => { fs.mkdirSync(path.join(names.dataRoot(m.codexHome), 'agent-work-plan-elsewhere')); dated(names.dataRoot(m.codexHome), CHANGED); }, why: 'files.dataRoot' },
    'plans an uninstall copied out': { change: (m) => fs.mkdirSync(path.join(m.codexHome, 'agent-work-plan-plans-2026-12-15T10-00-00Z')), why: 'files.leftCopies' },
    'an editor\'s extensions folder': { change: () => { fs.mkdirSync(path.join(editors, `x.y-${Date.now()}`)); dated(editors, CHANGED); }, why: 'files.editors' },
    'the codex program': { change: (m) => dated(m.program, CHANGED), why: 'inputs.program' },
    'the channel': { opts: { channel: { args: ['--profile', 'other'] } }, why: 'inputs.channel' },
    'the Python found': { opts: { find: async () => ({ ...PY, executable: '/opt/python3', version: '3.12' }) }, why: 'inputs.python' },
    'a setting config.json is written from': { opts: { config: { 'agentTower.chat.replyImages': false } }, why: 'inputs.settings' },
    'the token mode': { opts: { config: { 'agentTower.tokenMode': 'interface' } }, why: 'inputs.settings' },
    'the reader\'s time zone': { opts: { zone: 'Europe/Paris' }, why: 'inputs.zone' },
    'the workspace folders': { opts: { folders: ['/work/other'] }, why: 'inputs.cwds' },
    'this editor\'s extensions': { opts: { extensions: ['someone.else'] }, why: 'inputs.extensions' },
    'the plugin this extension carries': { change: () => write(path.join(tree, 'agent-work-plan', 'hooks', 'hooks.json'), '{"hooks":{}}\n'), why: 'source.digest' },
  };
  try {
    for (const [name, { change = () => {}, opts = {}, why }] of Object.entries(changes)) {
      const m = machine((st) => { st.review = [HOOK(0)]; });
      const first = await load(m, { source: tree });
      const again = await load(m, { source: tree });
      change(m);
      const next = await load(m, { source: tree, ...opts });
      assert.deepEqual([first.opens, again.opens, next.opens], [1, 0, 1], `${name}: unchanged, no app-server; changed, one`);
      assert.ok(next.lines.some((l) => l.includes(`looking at Codex: ${why} changed since the last look`)), `${name}: the log names ${why}: ${next.lines.join(' | ')}`);
      for (const w of [first, again, next]) w.plan.dispose();
      if (name === 'the plugin this extension carries') fs.cpSync(plugin.SOURCE, tree, { recursive: true, force: true });
    }
  } finally {
    if (was === undefined) delete process.env.VSCODE_EXTENSIONS; else process.env.VSCODE_EXTENSIONS = was;
  }
});

test('kept findings a day old, or in a form this build does not read, are not taken up, and the look keeps new ones', async () => {
  for (const [name, spoil, said] of [
    ['a day old', (m) => { const v = JSON.parse(fs.readFileSync(storeOf(m), 'utf8')); v.records.forEach((r) => { r.at -= MAX_AGE_MS; }); fs.writeFileSync(storeOf(m), JSON.stringify(v)); }, 'more than a day old'],
    ['not JSON', (m) => fs.writeFileSync(storeOf(m), 'not json'), 'in a form this build does not read'],
    ['another format', (m) => fs.writeFileSync(storeOf(m), JSON.stringify({ format: 0, records: [] })), 'in a form this build does not read'],
    ['findings in no known form', (m) => { const v = JSON.parse(fs.readFileSync(storeOf(m), 'utf8')); v.records.forEach((r) => { r.found.review = 'x'; }); fs.writeFileSync(storeOf(m), JSON.stringify(v)); }, 'not in a form this build reads'],
  ]) {
    const m = machine();
    const first = await load(m);
    const again = await load(m);
    spoil(m);
    const next = await load(m);
    const after = await load(m);
    assert.deepEqual([first.opens, again.opens, next.opens, after.opens], [1, 0, 1, 0], `${name}: looked at again once, then kept anew`);
    assert.ok(next.lines.some((l) => l.includes(said)), `${name}: the log says why: ${next.lines.join(' | ')}`);
    for (const w of [first, again, next, after]) w.plan.dispose();
  }
});

test('a window with other folders keeps its own findings beside those of the first', async () => {
  const m = machine();
  const a = await load(m, { folders: ['/work/a'] });
  const b = await load(m, { folders: ['/work/b'] });
  const a2 = await load(m, { folders: ['/work/a'] });
  const b2 = await load(m, { folders: ['/work/b'] });
  assert.deepEqual([a.opens, b.opens, a2.opens, b2.opens], [1, 1, 0, 0]);
  for (const w of [a, b, a2, b2]) w.plan.dispose();
});

test('a pass that met a failure, or saw what it goes by change while it looked, keeps nothing; the next one that did neither keeps what it found', async () => {
  const settingsFail = machine();
  const ok = settingsFail.f.e.writePluginSettings;
  settingsFail.f.e.writePluginSettings = async () => { throw new Error('disk full'); };
  const failed = await load(settingsFail);
  settingsFail.f.e.writePluginSettings = ok;
  const looked = await load(settingsFail);
  const taken = await load(settingsFail);
  assert.deepEqual([failed.opens, looked.opens, taken.opens], [1, 1, 0], 'writing config.json failed: nothing kept, so the next load looks again and keeps');

  const strayFail = machine((st) => { st.others = [OTHER_ID]; });
  const drop = strayFail.f.e.dropStrayPlugins;
  strayFail.f.e.dropStrayPlugins = async () => { throw new Error('config.toml is locked'); };
  const held = await load(strayFail);
  strayFail.f.e.dropStrayPlugins = drop;
  const heldAgain = await load(strayFail);
  const heldTaken = await load(strayFail);
  assert.deepEqual([held.opens, heldAgain.opens, heldTaken.opens], [1, 1, 0], 'taking out a stray copy failed: tried again at the next load');

  const moving = machine((st) => { st.review = [HOOK(0)]; });
  const list = moving.f.e.pluginHooks;
  moving.f.e.pluginHooks = async (o) => { write(path.join(moving.codexHome, 'config.toml'), 'trusted by another window\n'); return list(o); };
  const during = await load(moving);
  moving.f.e.pluginHooks = list;
  const after = await load(moving);
  const steady = await load(moving);
  assert.deepEqual([during.opens, after.opens, steady.opens], [1, 1, 0], 'config.toml changed during the look: nothing kept');
  assert.ok(during.lines.some((l) => /changed while Codex was looked at, so what it found is not kept/.test(l)));

  const failedInstall = machine((st) => { st.current = false; st.installFails = 'Codex said no'; });
  const no = await load(failedInstall);
  const noAgain = await load(failedInstall);
  assert.deepEqual([no.opens, noAgain.opens, !!noAgain.plan.planNotice()], [1, 1, true], 'a failed install is looked at again at each load');
  for (const w of [failed, looked, taken, held, heldAgain, heldTaken, during, after, steady, no, noAgain]) w.plan.dispose();
});

test('Install, Stop Loading, Trust, a settings change and the pages\' trust answer each reach Codex, and the next load reads from Codex again', async () => {
  const actions = {
    'Install': async (w) => { await w.control.state.handlers[COMMANDS.install](); },
    'Stop Loading': async (w) => { await w.control.state.handlers[COMMANDS.stop](); },
    'Trust': async (w) => { w.control.state.answers.splice(0, Infinity, [TRUST_ASK, 'Trust them']); await w.control.state.handlers[COMMANDS.trust](); },
    'a change of the settings': async (w) => { w.control.setConfig('agentTower.chat.conversationBrief', false); },
  };
  for (const [name, act] of Object.entries(actions)) {
    const m = machine((st) => { st.review = [HOOK(0)]; });
    const first = await load(m);
    const again = await load(m);
    assert.equal(again.opens, 0, `${name}: the load before it takes the findings up`);
    await act(again);
    await again.plan.whenIdle();
    assert.ok(again.opens >= 1, `${name}: it starts an app-server`);
    const next = await load(m);
    assert.equal(next.opens, 1, `${name}: what was kept is dropped, so the next load looks at Codex`);
    for (const w of [first, again, next]) w.plan.dispose();
  }
  /* The pages answer the trust ask after a load that picked up the findings. */
  const m = machine((st) => { st.review = [HOOK(0)]; });
  const first = await load(m);
  const yes = await load(m);
  assert.equal(yes.opens, 0, 'the findings are taken up');
  await yes.plan.beforeTurn();
  assert.equal(await yes.plan.answerTrustAsk('trust'), true);
  assert.deepEqual([yes.opens, yes.lines.some((l) => /what it found stands/.test(l)), m.f.names().filter((n) => n === 'trustPluginHooks').length], [1, true, 1],
    'the findings are taken up, and the one session is the trust');
  const next = await load(m);
  assert.equal(next.opens, 1, 'what was kept is dropped once the trust was written');
  for (const w of [first, yes, next]) w.plan.dispose();
});

test('with the stand-in app-server: the load that installs keeps nothing, the next one keeps what it finds, and the one after starts no app-server until config.toml changes', async () => {
  const home = tmp(), codexHome = tmp(), storage = tmp();
  const logFile = path.join(tmp(), 'requests.jsonl');
  const fakeServer = path.join(ROOT, 'test', 'fake-codex-app-server.js');
  const extra = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
  const starts = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter((l) => l.includes('"method":"initialize"')).length; } catch (_) { return 0; } };
  const loadReal = async () => {
    const { vscode, control } = fake.create();
    control.state.answers.push([TRUST_ASK, 'Not now']);
    const lines = [];
    const plan = createCodexWorkPlan({ vscode, storage, home, find: async () => PY, env: process.env, zone: () => 'America/Los_Angeles', log: (l) => lines.push(l),
      channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: codexHome, FAKE_CODEX_LOG: logFile } }] });
    await plan.start();
    await plan.whenIdle();
    const out = { starts: starts(), notice: plan.planNotice(), lines };
    plan.dispose();
    return out;
  };
  const installs = await loadReal();
  /* As if the next load came a while later: nothing the install wrote is so recent that the findings are not kept. */
  age(codexHome);
  age(home);
  const looks = await loadReal();
  const takes = await loadReal();
  fs.appendFileSync(path.join(codexHome, 'config.toml'), '\n');
  dated(path.join(codexHome, 'config.toml'), CHANGED);
  const changed = await loadReal();
  assert.deepEqual([installs.starts, looks.starts, takes.starts, changed.starts], [1, 2, 2, 3],
    'one app-server for the install and one for the look after it, none while nothing changed, one once config.toml changed');
  assert.ok(installs.lines.some((l) => /changed while Codex was looked at/.test(l)), 'the install changed what the look goes by');
  assert.deepEqual([takes.notice, takes.notice && takes.notice.command], [looks.notice, COMMANDS.trust], 'the hooks still wait for trust, as the look found');
});

/* What a later build would keep: the same file in a form one higher, with a record this build cannot read. */
const laterStore = (file, i) => `${JSON.stringify({ format: FORMAT + 1, records: [{ key: `later-${i}`, at: Date.now(), facts: { v: i }, found: { kept: i }, more: 'a later field' }] })}\n`;

test('a later build\'s findings in a newer form, that build and this one writing in turn for twenty rounds: this build takes nothing up from them and never rewrites or removes the file', () => {
  const storage = tmp();
  const file = path.join(storage, STORE_FILE);
  const ours = createStore(storage);
  const facts = { source: {}, inputs: { n: 1 }, files: {} };
  const changed = [];
  for (let i = 0; i < 20; i++) {
    fs.writeFileSync(file, laterStore(file, i));
    const before = fs.readFileSync(file, 'utf8');
    const found = ours.find(facts);
    const not = ours.keep(facts, { codexHome: '/h', others: [], review: [] });
    ours.drop();
    let after = null;
    try { after = fs.readFileSync(file, 'utf8'); } catch (_) { after = null; }
    if (after !== before) changed.push(i);
    if (i === 0) assert.deepEqual([found.found, /newer form/.test(found.why || ''), /newer form/.test(not)], [undefined, true, true]);
  }
  assert.deepEqual(changed, [], 'the later build\'s file is the same, byte for byte, after every round');
});

test('windows of this build loading twenty times while a later build keeps its findings in a newer form: each looks at Codex and leaves the later build\'s file as it was', async () => {
  const m = machine();
  const changed = [];
  let opens = 0;
  for (let i = 0; i < 20; i++) {
    fs.mkdirSync(m.storage, { recursive: true });
    fs.writeFileSync(storeOf(m), laterStore(storeOf(m), i));
    const before = fs.readFileSync(storeOf(m), 'utf8');
    const w = await load(m);
    opens += w.opens;
    if (fs.readFileSync(storeOf(m), 'utf8') !== before) changed.push(i);
    w.plan.dispose();
  }
  assert.deepEqual([changed, opens], [[], 20]);
});
