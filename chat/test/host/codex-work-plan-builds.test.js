// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Windows of two builds of Agent Tower sharing one Codex home (src/host/codex-work-plan.js with
 * src/engines/codex/plugin.js). Each window has its own opener, talks to the stand-in app-server
 * (test/fake-codex-app-server.js) and carries its build's plugin tree. An older build leaves a newer build's copy
 * alone, and two builds that cannot be put in order leave each other's. A build from before the STAGED_BY note
 * reinstalls its own copy whenever it finds another one; a newer window then waits before installing its own again, so
 * the two do not swap copies on every pass, and says once in a notification which older Agent Tower does it. Windows of
 * two editors whose token modes differ leave whether Codex loads the plugin to the editor that chose its mode last.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

/* The start times of the codex programs running, for each look at Codex's cache (codex-work-plan.js lookAtOldCaches,
   and the engine's install after it installs): none, as in this test's world, where the stand-in app-server runs as
   Node. No check here is about that look, so none depends on what it finds; without this each look would read every
   process of this machine in /proc and take what runs there. The windows get it as cacheStarts. The engine's
   installPlugin hands install() no cacheStarts, so codex-starts.js gives it too, set before anything loads
   plugin-strays.js or plugin-python.js, which take codexStarts from it as they load. */
let startsAsked = 0;
const NO_CODEX = async () => { startsAsked++; return []; };
require('../../../src/engines/codex/codex-starts').codexStarts = NO_CODEX;
let procReads = 0;
const readdirSync = fs.readdirSync;
fs.readdirSync = function (dir, ...rest) { if (dir === '/proc') procReads++; return readdirSync.call(this, dir, ...rest); };

const fake = require('./fake-vscode');
const { createCodexWorkPlan, localOpener, olderInstalled, COMMANDS } = require('../../src/host/codex-work-plan');
const plugin = require('../../../src/engines/codex/plugin');
const names = require('../../../src/engines/codex/plugin-names');
const { PY } = require('./fake-codex-engine');

const ROOT = path.join(__dirname, '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
const OLD = Object.freeze({ version: '1.1.0', installed: 1000 });
const NEW = Object.freeze({ version: '1.3.0', installed: 2000 });
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-builds-')));
/* The build recorded in the staged marketplace's STAGED_BY note (plugin.js), { version, installed }, or null. */
const stamp = (r) => {
  try { const v = JSON.parse(fs.readFileSync(path.join(r.stage, '.staged-by.json'), 'utf8')); return { version: v.version, installed: v.installed }; } catch (_) { return null; }
};
const ROUNDS = 20;

/* A copy of the plugin this extension carries with one extra line in a hook script, so it has another digest. */
function treeOf(dir) {
  fs.cpSync(plugin.SOURCE, dir, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
  fs.appendFileSync(path.join(dir, 'agent-work-plan', 'hooks', 'run-event.js'), '\n// another build\n');
  return dir;
}

/* One home folder, Codex home and global storage shared by every window. */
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

/* A window of `build` carrying `tree`. `tree` and `build` go to every engine method, as each build would have its own
   engine, and NO_CODEX to the window and to every engine method for the look at Codex's cache. Passes run only when the test calls sync(), in place of the watch on config.toml; the watch and the
   ten-minute pass are set an hour out. */
function windowOf(r, { tree = plugin.SOURCE, build, backOffMs, olderBuilds, editor, mode } = {}) {
  const { vscode, control } = fake.create();
  if (editor) vscode.env.machineId = editor;
  if (mode) control.state.config['agentTower.tokenMode'] = mode;
  const lines = [];
  const base = localOpener({ channels: r.channels, env: process.env, storage: r.storage, home: r.home });
  const open = (fn) => base((e) => fn(Object.fromEntries(Object.entries(e).map(([k, m]) => [k, (o = {}) => m({ ...o, source: tree, build, cacheStarts: NO_CODEX })]))));
  const plan = createCodexWorkPlan({ vscode, storage: r.storage, home: r.home, find: async () => PY, env: { ...process.env, CODEX_HOME: r.codexHome },
    zone: () => 'America/Los_Angeles', channels: r.channels, open, source: tree, build, log: (l) => lines.push(l), watchMs: 3600e3, everyMs: 3600e3,
    cacheStarts: NO_CODEX, ...(backOffMs ? { backOffMs } : {}), ...(olderBuilds ? { olderBuilds } : {}) });
  return { plan, control, lines, installs: () => lines.filter((l) => / installed the plugin /.test(l)).length,
    waits: () => lines.filter((l) => /put its copy of the plugin back/.test(l)),
    told: () => control.state.said.filter((x) => /older (build of )?Agent Tower/.test(x.message)) };
}

/* Plays the older build finding a copy that is not its own: stages its tree with no note and has Codex install it. */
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

test('an older build\'s window and its Install command leave a newer build\'s copy in place, and the log says so once', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW });
  await newer.plan.sync();
  assert.equal(r.held(), r.ours, 'the newer window installs its copy');
  const older = windowOf(r, { tree: r.oldTree, build: OLD });
  await older.plan.sync();
  await older.plan.sync();
  assert.deepEqual([r.held(), older.installs()], [r.ours, 0], 'the older window does not replace it');
  await older.control.state.handlers[COMMANDS.install]();
  assert.equal(r.held(), r.ours, 'the older window\'s Install command does not replace it either');
  assert.deepEqual(stamp(r), NEW, 'the STAGED_BY note still names the newer build');
  assert.equal(older.lines.filter((l) => /the copy a newer build of Agent Tower installed \(1\.3\.0, installed /.test(l)).length, 1, 'said once');
  assert.equal(newer.installs(), 1);
  older.plan.dispose();
  newer.plan.dispose();
});

test('after a build without the STAGED_BY note puts its copy back, a newer window installs nothing while it waits', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [60e3] });
  await newer.plan.sync();
  assert.equal(r.held(), r.ours);
  const noted = stamp(r);
  await olderPutsBack(r);
  assert.equal(r.held(), r.theirs, 'the earlier build put its copy back');
  for (let i = 0; i < 5; i++) await newer.plan.sync();
  assert.deepEqual([r.held(), newer.installs()], [r.theirs, 1], 'after five more passes the window has not installed its copy again');
  assert.deepEqual([noted, stamp(r)], [NEW, null], 'the note named the newer build, and the older build\'s staging left none');
  assert.equal(newer.waits().length, 1, 'the reason for the wait is logged once');
  assert.match(newer.waits()[0], /that copy is left there until \d{4}-\d\d-\d\dT/);
  newer.plan.dispose();
});

test('after the wait the newer window reinstalls its copy and keeps it; if the copy is replaced again, the next wait is longer', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [300, 3000] });
  await newer.plan.sync();
  await olderPutsBack(r);
  await newer.plan.sync();
  assert.deepEqual([r.held(), newer.installs(), newer.waits().length], [r.theirs, 1, 1], 'it waits');
  assert.equal(await until(() => newer.installs() === 2), true, 'the copy is reinstalled after the wait');
  await newer.plan.whenIdle();
  assert.deepEqual([r.held(), stamp(r)], [r.ours, NEW]);
  await newer.plan.sync();
  await newer.plan.sync();
  assert.equal(newer.installs(), 2, 'its copy stays, and it is not installed again');
  await olderPutsBack(r);
  await newer.plan.sync();
  const line = newer.waits()[1] || '';
  const at = Date.parse((/until (\S+) rather/.exec(line) || [])[1]);
  assert.equal(at - Date.now() > 1000, true, `replaced again within seconds, so the next wait is longer: ${line}`);
  assert.deepEqual([r.held(), newer.installs()], [r.theirs, 2]);
  newer.plan.dispose();
});

test('when the wait is over before the pass that began it ends, the newer window still reinstalls its copy after that pass', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [1, 3000] });
  await newer.plan.sync();
  await olderPutsBack(r);
  await newer.plan.sync();
  assert.equal(newer.waits().length, 1, 'it waits');
  assert.equal(await until(() => newer.installs() === 2), true, 'the copy is reinstalled after the pass that began the wait');
  await newer.plan.whenIdle();
  assert.deepEqual([r.held(), stamp(r)], [r.ours, NEW]);
  newer.plan.dispose();
});

test('with one build, a copy left by an earlier build is replaced at once, and two windows install it only once', async () => {
  const r = room();
  await olderPutsBack(r);
  const one = windowOf(r, { build: NEW });
  const two = windowOf(r, { build: NEW });
  await one.plan.sync();
  await two.plan.sync();
  await one.plan.sync();
  await two.plan.sync();
  assert.deepEqual([r.held(), one.installs() + two.installs(), one.waits().length + two.waits().length], [r.ours, 1, 0],
    'no window of this build waits for a copy left by a build that is no longer running');
  one.plan.dispose();
  two.plan.dispose();
});

test('an older build\'s window and a newer build\'s, twenty passes each in turn: the newer copy is installed once and never replaced', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW });
  const older = windowOf(r, { tree: r.oldTree, build: OLD });
  await newer.plan.sync();
  for (let i = 0; i < ROUNDS; i++) { await older.plan.sync(); await newer.plan.sync(); }
  assert.deepEqual([r.held(), newer.installs(), older.installs(), stamp(r)], [r.ours, 1, 0, NEW]);
  older.plan.dispose();
  newer.plan.dispose();
});

test('two builds that cannot be put in order (one version, no install time), twenty passes each in turn: the copy in place stays and neither installs again', async () => {
  const r = room();
  const TIE = Object.freeze({ version: '1.3.0', installed: 0 });
  const one = windowOf(r, { build: TIE });
  const two = windowOf(r, { tree: r.oldTree, build: TIE });
  await one.plan.sync();
  for (let i = 0; i < ROUNDS; i++) { await two.plan.sync(); await one.plan.sync(); }
  assert.deepEqual([r.held(), one.installs(), two.installs()], [r.ours, 1, 0]);
  assert.equal(two.lines.filter((l) => /cannot be put in order/.test(l)).length, 1, 'the window that leaves the copy says why in its log, once');
  one.plan.dispose();
  two.plan.dispose();
});

test('a build without the STAGED_BY note putting its copy back twenty times: the newer window installs nothing more and says so once in a notification, naming the older Agent Tower installed', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [60e3], olderBuilds: () => ['1.1.0'] });
  await newer.plan.sync();
  for (let i = 0; i < ROUNDS; i++) { await olderPutsBack(r); await newer.plan.sync(); }
  const told = newer.told();
  assert.deepEqual([newer.installs(), told.length, told[0] && told[0].kind], [1, 1, 'warning']);
  assert.match(told[0].message, /older Agent Tower 1\.1\.0/);
  newer.plan.dispose();
});

test('with no older Agent Tower installed to name, the notification still says an older build replaced the copy', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [60e3], olderBuilds: () => [] });
  await newer.plan.sync();
  await olderPutsBack(r);
  await newer.plan.sync();
  assert.equal(newer.told().length, 1);
  assert.doesNotMatch(newer.told()[0].message, /\d+\.\d+\.\d+/);
  newer.plan.dispose();
});

test('the versions the notification names: copies of this extension in any editor\'s extensions folder older than this build, one marked for deletion included', () => {
  const home = tmp();
  const put = (editor, name, version, installed) => {
    const d = path.join(home, editor, 'extensions', name);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version, ...(installed ? { __metadata: { installedTimestamp: installed } } : {}) }));
  };
  put('.vscode-server', 'xnervwang.agent-tower-1.1.0', '1.1.0', 1000);
  put('.vscode-server', 'xnervwang.agent-tower-1.3.0', '1.3.0', 3000);
  put('.vscode-server', 'xnervwang.agent-tower-1.5.0', '1.5.0', 5000);
  put('.vscode-server', 'xnervwang.agent-towers-1.0.0', '1.0.0', 500);
  put('.vscode-insiders', 'xnervwang.agent-tower-1.3.0', '1.3.0', 4000);
  fs.writeFileSync(path.join(home, '.vscode-server', 'extensions', '.obsolete'), JSON.stringify({ 'xnervwang.agent-tower-1.1.0': true }));
  assert.deepEqual(olderInstalled({ version: '1.5.0', installed: 5000 }, { home }), ['1.1.0', '1.3.0']);
  assert.deepEqual(olderInstalled({ version: '1.1.0', installed: 900 }, { home }), []);
});

/* Whether config.toml has Codex load the plugin: 'true', 'false' or 'none'. */
const loadedIn = (r) => {
  let text = '';
  try { text = fs.readFileSync(path.join(r.codexHome, 'config.toml'), 'utf8'); } catch (_) { text = ''; }
  const m = /\[plugins\."agent-work-plan@agent-tower"\][^[]*?enabled = (true|false)/.exec(text);
  return m ? m[1] : 'none';
};

test('windows of two editors, one in Interface features: twenty passes each in turn leave Codex loading the plugin as the editor that chose last has it, and a mode picked later in the other editor then decides', async () => {
  const r = room();
  const all = windowOf(r, { build: NEW, editor: 'editor-all', mode: 'all' });
  const none = windowOf(r, { build: NEW, editor: 'editor-interface', mode: 'interface' });
  await all.plan.sync();
  await none.plan.sync();
  const first = loadedIn(r);
  const seen = [];
  for (let i = 0; i < ROUNDS; i++) {
    await all.plan.sync(); seen.push(loadedIn(r));
    await none.plan.sync(); seen.push(loadedIn(r));
  }
  assert.deepEqual([first, [...new Set(seen)]], ['false', ['false']], 'the Interface features editor opened its window last, and its choice stays');
  all.control.setConfig('agentTower.tokenMode', 'essential');
  await all.plan.whenIdle();
  const picked = loadedIn(r);
  const after = [];
  for (let i = 0; i < ROUNDS; i++) {
    await none.plan.sync(); after.push(loadedIn(r));
    await all.plan.sync(); after.push(loadedIn(r));
  }
  assert.deepEqual([picked, [...new Set(after)]], ['true', ['true']], 'the mode picked later in the other editor loads it, and it stays loaded');
  all.plan.dispose();
  none.plan.dispose();
});

/* The hashes config.toml holds as trusted, by hook key. */
const trustedIn = (r) => {
  let text = '';
  try { text = fs.readFileSync(path.join(r.codexHome, 'config.toml'), 'utf8'); } catch (_) { text = ''; }
  const out = {};
  for (const m of text.matchAll(/\[hooks\.state\."([^"]+)"\][^[]*?trusted_hash = "([^"]+)"/g)) out[m[1]] = m[2];
  return out;
};

test('while a newer window leaves an older build\'s copy in place, twenty times over, it offers no trust for that copy\'s hooks, and the trust given to its own copy stays', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW, backOffMs: [60e3], olderBuilds: () => ['1.1.0'] });
  await newer.plan.sync();
  await newer.plan.beforeTurn();
  assert.ok(newer.plan.trustAsk(), 'its own copy\'s hooks are asked about');
  assert.equal(await newer.plan.answerTrustAsk('trust'), true);
  const own = trustedIn(r);
  const asked = [];
  for (let i = 0; i < ROUNDS; i++) {
    await olderPutsBack(r);
    await newer.plan.sync();
    await newer.plan.beforeTurn();
    if (newer.plan.trustAsk()) { asked.push(i); await newer.plan.answerTrustAsk('trust'); }
  }
  const notice = newer.plan.planNotice();
  assert.deepEqual([asked, JSON.stringify(trustedIn(r)) === JSON.stringify(own), Object.keys(own).length > 0], [[], true, true]);
  assert.ok(!notice || notice.command !== COMMANDS.trust || !/click to trust/.test(notice.description || ''), `the row above the plan does not offer the trust: ${JSON.stringify(notice)}`);
  newer.plan.dispose();
});

test('an older build\'s window facing a newer build\'s copy offers no trust for its hooks; the Trust command says why and writes nothing', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW });
  await newer.plan.sync();
  const older = windowOf(r, { tree: r.oldTree, build: OLD });
  await older.plan.sync();
  await older.plan.beforeTurn();
  const before = JSON.stringify(trustedIn(r));
  const answer = await older.control.state.handlers[COMMANDS.trust]();
  assert.deepEqual([older.plan.trustAsk(), answer, JSON.stringify(trustedIn(r)) === before], [null, false, true]);
  assert.equal(older.control.state.said.filter((x) => x.options && x.options.modal).length, 0, 'no trust dialog opens');
  const saidBefore = older.control.state.said.length;
  await older.control.state.handlers[COMMANDS.install]();
  assert.deepEqual(older.control.state.said.slice(saidBefore).map((x) => x.kind), ['info'], 'the Install command, leaving the newer copy, says why the hooks are not offered, with no error');
  await newer.plan.beforeTurn();
  assert.ok(newer.plan.trustAsk(), 'the newer build\'s window, whose copy Codex holds, asks');
  older.plan.dispose();
  newer.plan.dispose();
});

test('stagedBy reads a note with no build id as the version and install time alone', () => {
  const stage = tmp();
  fs.writeFileSync(path.join(stage, plugin.STAGED_BY), `${JSON.stringify({ version: '1.3.0', installed: 2000, digest: 'd', pid: 1, start: 's', domain: 'x' })}\n`);
  assert.deepEqual(plugin.stagedBy(stage), { version: '1.3.0', installed: 2000 });
  fs.writeFileSync(path.join(stage, plugin.STAGED_BY), '{"version":"1.3.0"}\n');
  assert.deepEqual(plugin.stagedBy(stage), { version: '1.3.0', installed: 0 }, 'a note with no install time');
});

test('the log names a newer build whose note has no build id by its version and install time', async () => {
  const r = room();
  const newer = windowOf(r, { build: NEW });
  await newer.plan.sync();
  const older = windowOf(r, { tree: r.oldTree, build: OLD });
  await older.plan.sync();
  assert.ok(older.lines.includes('Codex work plan: the copy a newer build of Agent Tower installed (1.3.0, installed 1970-01-01T00:00:02.000Z) is left in place'),
    older.lines.join('\n'));
  older.plan.dispose();
  newer.plan.dispose();
});

const ID_A = '34db0a2da164.20261220T031512345Z', ID_B = '34db0a2da164+.20261220T041512345Z';

test('buildAt names the package\'s build id from build-id.json beside package.json, and none for a copy without one', () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '1.6.0', __metadata: { installedTimestamp: 2000 } }));
  assert.deepEqual(plugin.buildAt(root), { version: '1.6.0', installed: 2000, id: '' });
  fs.writeFileSync(path.join(root, 'build-id.json'), JSON.stringify({ id: ID_A, commit: '34db0a2da1640000000000000000000000000000', dirty: false, packed: '2026-12-20T03:15:12.345Z' }));
  assert.deepEqual(plugin.buildAt(root), { version: '1.6.0', installed: 2000, id: ID_A });
});

test('the staged copy\'s note keeps the build id of the package that staged it, and stagedBy gives it', async () => {
  const r = room();
  const w = windowOf(r, { build: { ...NEW, id: ID_A } });
  await w.plan.sync();
  assert.equal(r.held(), r.ours);
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.stage, plugin.STAGED_BY), 'utf8')).id, ID_A);
  assert.deepEqual(plugin.stagedBy(r.stage), { ...NEW, id: ID_A });
  w.plan.dispose();
});

test('the log names a newer build by the build id its note has; an older build of a later id still leaves its copy', async () => {
  const r = room();
  const newer = windowOf(r, { build: { ...NEW, id: ID_A } });
  await newer.plan.sync();
  const older = windowOf(r, { tree: r.oldTree, build: { ...OLD, id: ID_B } });
  await older.plan.sync();
  assert.equal(r.held(), r.ours, 'the build id does not make the older build newer');
  assert.ok(older.lines.includes(`Codex work plan: the copy a newer build of Agent Tower installed (1.3.0, installed 1970-01-01T00:00:02.000Z, build ${ID_A}) is left in place`),
    older.lines.join('\n'));
  older.plan.dispose();
  newer.plan.dispose();
});

test('two packages of one version, which differ only in their build ids, cannot be put in order and leave each other\'s copy', async () => {
  const r = room();
  const a = windowOf(r, { build: { ...NEW, id: ID_A } });
  await a.plan.sync();
  const b = windowOf(r, { tree: r.oldTree, build: { ...NEW, id: ID_B } });
  await b.plan.sync();
  assert.deepEqual([r.held(), b.installs()], [r.ours, 0]);
  assert.ok(b.lines.some((l) => l.startsWith(`Codex work plan: the copy another build of Agent Tower installed (1.3.0, installed 1970-01-01T00:00:02.000Z, build ${ID_A}) is left in place: the two builds cannot be put in order`)),
    b.lines.join('\n'));
  b.plan.dispose();
  a.plan.dispose();
});

test('the windows above looked at Codex\'s cache with the start times the test gave, and none read this machine\'s processes', () => {
  assert.deepEqual([procReads, startsAsked > 0], [0, true], `/proc read ${procReads} times, the test's start times asked ${startsAsked} times`);
});
