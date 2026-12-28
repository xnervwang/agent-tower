// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cw = require('../../src/claude-workplan');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-others-')));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };

/* A stand-in claude program that keeps settings.json as enable and disable do, and fails to disable `stuck`. */
function fakeClaude(dir, config, { stuck = '' } = {}) {
  const log = path.join(dir, 'calls.log');
  const body = `const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), c = ${JSON.stringify(config)};
fs.appendFileSync(${JSON.stringify(log)}, a.join(' ') + '\\n');
if (${JSON.stringify(stuck)} && a[2] === ${JSON.stringify(stuck)}) { console.error('it failed'); process.exit(1); }
const f = path.join(c, 'settings.json');
let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { s = {}; }
if (a[1] === 'disable' || a[1] === 'enable') { s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [a[2]]: a[1] === 'enable' }); fs.mkdirSync(c, { recursive: true }); fs.writeFileSync(f, JSON.stringify(s)); }
`;
  let file;
  if (process.platform !== 'win32') {
    file = path.join(dir, 'claude');
    fs.writeFileSync(file, `#!${process.execPath}\n${body}`, { mode: 0o755 });
  } else {
    fs.writeFileSync(path.join(dir, 'claude.js'), body);
    file = path.join(dir, 'claude.cmd');
    fs.writeFileSync(file, `@"${process.execPath}" "%~dp0claude.js" %*\r\n`);
  }
  return { file, calls: () => (read(log) || '').split('\n').filter(Boolean) };
}

/* Claude Code's records for `copies`: { ref: folder | null }, each listed as installed, its marketplace at the folder. */
function records(config, copies, { extra = {} } = {}) {
  const plugins = {}, known = {};
  for (const [ref, dir] of Object.entries(copies)) {
    plugins[ref] = [{ scope: 'user' }];
    if (dir) known[ref.split('@')[1]] = { source: { source: 'directory', path: dir }, installLocation: dir };
  }
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
  write(path.join(config, 'plugins', 'known_marketplaces.json'), JSON.stringify(known));
  const marketplaces = {};
  for (const [market, dir] of Object.entries(extra)) marketplaces[market] = { source: { source: 'directory', path: dir } };
  write(path.join(config, 'settings.json'), JSON.stringify(Object.keys(marketplaces).length ? { extraKnownMarketplaces: marketplaces } : {}));
}

test('ownerOf names the extension whose global storage a folder is in', () => {
  assert.equal(cw.ownerOf('/home/u/.vscode-server/data/User/globalStorage/pub.some-ext/work-plan-plugin'), 'pub.some-ext');
  assert.equal(cw.ownerOf('/Users/u/Library/Application Support/Code/User/globalStorage/Pub.Other/claude-plugin'), 'pub.other');
  assert.equal(cw.ownerOf('C:\\Users\\u\\AppData\\Roaming\\Code\\User\\globalStorage\\pub.win\\plugin'), 'pub.win');
  assert.equal(cw.ownerOf('/home/u/.some-tool/marketplace/claude'), '');
  assert.equal(cw.ownerOf('/home/u/globalStorage'), '', 'no extension folder after it');
});

test('a copy whose marketplace is in the global storage of an uninstalled extension is a stray; one an installed extension keeps is not', () => {
  const config = tmp(), root = tmp();
  const storage = (id) => path.join(root, 'User', 'globalStorage', id, 'work-plan-plugin');
  const plain = path.join(root, 'tool', 'marketplace');
  fs.mkdirSync(storage('pub.kept'), { recursive: true });
  fs.mkdirSync(storage('pub.gone'), { recursive: true });
  fs.mkdirSync(plain, { recursive: true });
  records(config, {
    'agent-work-plan@kept-market': storage('pub.kept'),
    'agent-work-plan@gone-market': storage('pub.gone'),
    'agent-work-plan@folder-gone-market': storage('pub.gone-too'),
    'agent-work-plan@plain-market': plain,
    'agent-work-plan@plain-gone-market': path.join(root, 'nowhere'),
    'agent-work-plan@unrecorded-market': null,
    [cw.REF]: null,
  });
  const installed = (id) => id === 'pub.kept';
  assert.deepEqual(cw.copiesLoaded(config).filter((ref) => cw.kept(config, ref, installed)), ['agent-work-plan@kept-market', 'agent-work-plan@plain-market', 'agent-work-plan@unrecorded-market']);
  assert.deepEqual(cw.strays({ config, installed }), ['agent-work-plan@folder-gone-market', 'agent-work-plan@gone-market', 'agent-work-plan@plain-gone-market']);
  assert.deepEqual(cw.copiesLoaded(config).length, 6, 'this copy is not among them');
});

test('a copy whose marketplace is in the global storage of an extension Agent Tower replaces is a stray, even while that extension is installed', () => {
  const config = tmp(), root = tmp();
  const storage = (id) => path.join(root, 'User', 'globalStorage', id, 'work-plan-plugin');
  for (const id of ['xnervwang.claude-code-plus', 'pub.kept']) fs.mkdirSync(storage(id), { recursive: true });
  records(config, { 'agent-work-plan@claude-code-plus': storage('xnervwang.claude-code-plus'), 'agent-work-plan@kept-market': storage('pub.kept') });
  assert.deepEqual(cw.strays({ config, installed: () => true }), ['agent-work-plan@claude-code-plus']);
});

test('the marketplace Claude Code keeps only in settings.json counts as well', () => {
  const config = tmp(), root = tmp();
  const dir = path.join(root, 'User', 'globalStorage', 'pub.listed', 'plugin');
  records(config, { 'agent-work-plan@extra-market': null }, { extra: { 'extra-market': dir } });
  assert.deepEqual(cw.marketFolders(config, 'extra-market'), [dir]);
  assert.deepEqual(cw.strays({ config, installed: () => false }), ['agent-work-plan@extra-market']);
  assert.deepEqual(cw.strays({ config, installed: (id) => id === 'pub.listed' }), []);
});

test('installedHere looks for an unmarked copy of the extension in every editor\'s extensions folder', () => {
  const home = tmp();
  const exts = path.join(home, '.vscode-server', 'extensions');
  fs.mkdirSync(path.join(exts, 'pub.some-ext-2.1.0'), { recursive: true });
  fs.mkdirSync(path.join(exts, 'pub.some-ext-extra-1.0.0'), { recursive: true });
  assert.equal(cw.installedHere('pub.some-ext', home), true);
  assert.equal(cw.installedHere('pub.some', home), false, 'a longer name is not a copy of it');
  write(path.join(exts, '.obsolete'), JSON.stringify({ 'pub.some-ext-2.1.0': true }));
  assert.equal(cw.installedHere('pub.some-ext', home), false, 'a copy the editor is deleting is not installed');
  fs.mkdirSync(path.join(home, '.vscode', 'extensions', 'pub.some-ext-2.2.0'), { recursive: true });
  assert.equal(cw.installedHere('pub.some-ext', home), true);
});

test('dropStrays disables each stray and leaves the kept copies and the plans alone', async () => {
  const config = tmp(), root = tmp(), bin = tmp();
  const gone = path.join(root, 'User', 'globalStorage', 'pub.gone', 'plugin');
  const kept = path.join(root, 'User', 'globalStorage', 'pub.kept', 'plugin');
  records(config, { 'agent-work-plan@gone-market': gone, 'agent-work-plan@kept-market': kept, 'agent-work-plan@stuck-market': path.join(root, 'x') });
  write(path.join(config, 'plugins', 'data', 'agent-work-plan-gone-market', 'aaaa.json'), '{"nodes":[]}');
  const claude = fakeClaude(bin, config, { stuck: 'agent-work-plan@stuck-market' });
  const installed = (id) => id === 'pub.kept';
  const r = await cw.dropStrays({ claude: claude.file, config, installed });
  assert.deepEqual(r.dropped, ['agent-work-plan@gone-market']);
  assert.deepEqual(r.left.map((l) => [l.ref, l.said]), [['agent-work-plan@stuck-market', 'it failed']]);
  assert.deepEqual(json(path.join(config, 'settings.json')).enabledPlugins, { 'agent-work-plan@gone-market': false });
  assert.equal(read(path.join(config, 'plugins', 'data', 'agent-work-plan-gone-market', 'aaaa.json')), '{"nodes":[]}');
  assert.deepEqual(cw.strays({ config, installed }), ['agent-work-plan@stuck-market'], 'a disabled stray is not loaded any more');
  const again = await cw.dropStrays({ claude: claude.file, config, installed: (id) => id === 'pub.kept' });
  assert.deepEqual(again.dropped, []);
  assert.deepEqual(claude.calls().filter((c) => c.includes('gone-market')), ['plugin disable agent-work-plan@gone-market'], 'disabled once');
});

test('follow re-enables a copy an earlier build turned off in favour of another copy, and deletes the marker that build left', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: false } }));
  write(path.join(cw.planDir(config), cw.YIELDED_MARKER), 'an earlier build\n');
  const claude = fakeClaude(bin, config);
  const mark = (m) => fs.existsSync(path.join(cw.planDir(config), m));
  assert.equal(await cw.follow({ unload: false, claude: claude.file, config }), 'loaded');
  assert.deepEqual([mark(cw.YIELDED_MARKER), cw.enabledIn(config, cw.REF)], [false, true]);
  assert.deepEqual(claude.calls(), [`plugin enable ${cw.REF}`]);
});

test('follow: the token mode alone keeps it off, and a copy the user disabled stays off', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const claude = fakeClaude(bin, config);
  const go = (unload) => cw.follow({ unload, claude: claude.file, config });
  const steps = [];
  steps.push(await go(true), await go(true), await go(false), await go(false));
  assert.deepEqual(steps, ['unloaded', 'unloaded', 'loaded', 'left']);
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: false } }));
  assert.equal(await go(false), 'left', 'disabled by the user, no mark');
  assert.equal(cw.enabledIn(config, cw.REF), false);
});

test('stopLoading drops the mark that another copy kept it off, so that the copy going does not load it again', async () => {
  const config = tmp(), bin = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const claude = fakeClaude(bin, config);
  write(path.join(cw.planDir(config), cw.YIELDED_MARKER), 'an earlier build\n');
  assert.equal((await cw.stopLoading({ claude: claude.file, config })).ok, true);
  assert.equal(fs.existsSync(path.join(cw.planDir(config), cw.YIELDED_MARKER)), false);
  assert.equal(await cw.follow({ unload: false, claude: claude.file, config }), 'left');
  assert.equal(cw.enabledIn(config, cw.REF), false);
});

/* The token mode's choice a window carries into follow(): when it took up the mode it has, and where; made up for the
   checks. */
const choiceOf = (writer, mode, at, how = 'changed') => ({ writer, mode, at, how, window: `window ${writer}`, app: 'Visual Studio Code' });
const BUILD = Object.freeze({ version: '1.27.0', installed: 0, build: 'cccccccccccc', plugin: '3333333333333333' });
/* Claude Code with the plugin registered and loaded, and the stand-in program; `turn(who)` follows the token mode as
   window `who` ({ unload, choice }) does on each pass. */
function room() {
  const config = tmp(), bin = tmp(), home = tmp();
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: true } }));
  const claude = fakeClaude(bin, config);
  const turn = (who) => cw.follow({ unload: who.unload, choice: who.choice, claude: claude.file, config, home, build: BUILD });
  const settings = () => read(path.join(config, 'settings.json'));
  return { config, home, claude, turn, settings };
}

test('two windows whose token modes differ, the later choice first: only its window ever changes settings.json, however often they take turns', async () => {
  const r = room();
  /* A window that kept the mode it started with while the user chose another one in a window opened later. */
  const stale = { unload: true, choice: choiceOf('stale', 'interface', 1000, 'started') };
  const later = { unload: false, choice: choiceOf('later', 'essential', 2000) };
  const before = r.settings();
  const steps = [];
  for (let i = 0; i < 20; i++) steps.push(await r.turn(i % 2 ? stale : later));
  assert.deepEqual(r.claude.calls(), [], 'neither runs claude plugin disable or enable');
  assert.equal(r.settings(), before, 'settings.json is not written');
  assert.deepEqual(steps.slice(0, 4), ['left', 'deferred', 'left', 'deferred']);
  assert.equal(fs.existsSync(path.join(cw.planDir(r.config), cw.UNLOADED_MARKER)), false, 'the window that defers leaves no mark either');
  const rec = cw.loadingChoice({ home: r.home, config: r.config });
  assert.deepEqual([rec.unload, rec.mode, rec.at, rec.how, rec.writer, rec.window, rec.app, rec.pid, rec.build],
    [false, 'essential', 2000, 'changed', 'later', 'window later', 'Visual Studio Code', process.pid, { version: '1.27.0', installed: 0, build: 'cccccccccccc' }]);
  assert.equal(typeof rec.machine, 'string');
});

test('two windows whose token modes differ, the earlier choice first: it follows its mode once, then the later one has the last word for good', async () => {
  const r = room();
  const stale = { unload: true, choice: choiceOf('stale', 'interface', 1000, 'started') };
  const later = { unload: false, choice: choiceOf('later', 'essential', 2000) };
  const steps = [];
  for (let i = 0; i < 20; i++) steps.push(await r.turn(i % 2 ? later : stale));
  assert.deepEqual(r.claude.calls(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`], 'settings.json changed twice, then never again');
  assert.deepEqual(steps.slice(0, 4), ['unloaded', 'loaded', 'deferred', 'left']);
  assert.equal(cw.enabledIn(r.config, cw.REF), true);
  /* The user then picks Interface features in the window that had deferred: its choice is the latest now. */
  stale.choice = choiceOf('stale', 'interface', 3000);
  assert.equal(await r.turn(stale), 'unloaded');
  assert.equal(await r.turn(later), 'deferred');
  assert.deepEqual(r.claude.calls().slice(2), [`plugin disable ${cw.REF}`]);
});

test('a window\'s own later choice always replaces its earlier one, even within the same millisecond', async () => {
  const r = room();
  assert.equal(await r.turn({ unload: true, choice: choiceOf('one', 'interface', 5000) }), 'unloaded');
  assert.equal(await r.turn({ unload: false, choice: choiceOf('one', 'all', 5000) }), 'loaded');
  assert.equal(cw.loadingChoice({ home: r.home, config: r.config }).mode, 'all');
});

test('a window whose choice matches the record follows it whenever it made it, and the record keeps the latest time', async () => {
  const r = room();
  await r.turn({ unload: true, choice: choiceOf('one', 'interface', 1000, 'started') });
  assert.equal(await r.turn({ unload: true, choice: choiceOf('two', 'interface', 500, 'started') }), 'unloaded');
  assert.equal(cw.loadingChoice({ home: r.home, config: r.config }).at, 1000, 'an older choice of the same kind does not move the record back');
  await r.turn({ unload: true, choice: choiceOf('three', 'interface', 4000, 'started') });
  assert.equal(cw.loadingChoice({ home: r.home, config: r.config }).at, 4000, 'a later one moves it on');
  assert.equal(await r.turn({ unload: false, choice: choiceOf('one', 'essential', 3000) }), 'deferred', 'so a choice made before it, of another kind, does not win');
});

test('a record of whether Claude Code loads the plugin in a newer format is only read: follow changes nothing and leaves the record as it is', async () => {
  const r = room();
  const file = cw.loadingFile(r.home);
  write(file, JSON.stringify({ v: 2, written: 'by a later build' }));
  const before = read(file);
  assert.equal(await r.turn({ unload: true, choice: choiceOf('one', 'interface', 9000) }), 'deferred');
  assert.deepEqual([r.claude.calls(), read(file), cw.loadingChoice({ home: r.home, config: r.config })], [[], before, null]);
  assert.equal(cw.loadingRecord({ home: r.home }).newer, true);
});

test('the record keeps one choice for each Claude Code folder', async () => {
  const r = room(), other = room();
  await cw.follow({ unload: false, choice: choiceOf('one', 'essential', 1000), claude: r.claude.file, config: r.config, home: r.home, build: BUILD });
  await cw.follow({ unload: true, choice: choiceOf('two', 'interface', 2000), claude: other.claude.file, config: other.config, home: r.home, build: BUILD });
  assert.deepEqual([cw.loadingChoice({ home: r.home, config: r.config }).mode, cw.loadingChoice({ home: r.home, config: other.config }).mode], ['essential', 'interface']);
  assert.equal(await cw.follow({ unload: true, choice: choiceOf('three', 'interface', 1500), claude: r.claude.file, config: r.config, home: r.home, build: BUILD }), 'unloaded',
    'the other folder\'s later choice does not count for this one');
  assert.equal(await cw.follow({ unload: false, choice: choiceOf('four', 'all', 1200), claude: r.claude.file, config: r.config, home: r.home, build: BUILD }), 'deferred',
    'while this folder\'s own later choice does');
});

/* A process that stands for the extension host of a window running another build; stop() resolves once it has exited
   and been collected. */
function idle() {
  const p = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e9)'], { stdio: 'ignore' });
  const done = new Promise((resolve) => { p.once('exit', () => resolve()); });
  return { pid: p.pid, stop: () => { if (p.exitCode === null && p.signalCode === null) p.kill(); return done; } };
}
/* The entry an Agent Tower window of any build writes for the supervisors (src/supervisors/window.js). */
const entryOf = (shared, pid, name) => write(path.join(shared, 'supervisors', 'windows', `${pid}.json`),
  JSON.stringify({ at: Date.now(), pid, name, folders: [], sessions: [] }));
const { ownDomain } = require('../../src/claude-workplan/pythons');
const { startOf } = require('../../../src/supervisors/proc-start');
/* A window of this build following `mode` (unload or not) with its turns, and one of a build that keeps no record. */
function pair(r, { unload, mode, at = 1000, shared }) {
  const turns = {};
  const me = { unload, choice: choiceOf('new', mode, at, 'started') };
  const ours = () => cw.follow({ unload: me.unload, choice: me.choice, claude: r.claude.file, config: r.config, home: r.home, build: BUILD, turns, shared });
  const older = () => cw.follow({ unload: !unload, claude: r.claude.file, config: r.config });
  return { turns, me, ours, older };
}

test('a window whose token mode a build that keeps no record undoes twice leaves Claude Code\'s settings, names that build\'s window, and follows again once it has gone', async (t) => {
  const r = room(), shared = tmp();
  const old = idle();
  t.after(old.stop);
  entryOf(shared, old.pid, 'old-project');
  const w = pair(r, { unload: true, mode: 'interface', shared });
  const steps = [];
  for (let i = 0; i < 10; i++) steps.push(await w.ours(), await w.older());
  assert.deepEqual(steps.slice(0, 8), ['unloaded', 'loaded', 'unloaded', 'loaded', 'held', 'left', 'held', 'left']);
  assert.deepEqual(r.claude.calls(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`],
    'each writes twice, and then neither again');
  assert.equal(cw.enabledIn(r.config, cw.REF), true, 'left as the other build has it');
  assert.deepEqual([w.turns.held.unload, w.turns.held.by.map((x) => [x.pid, x.window, x.start])], [true, [[old.pid, 'old-project', startOf(old.pid) || '']]]);
  const before = r.settings();
  assert.equal(await w.ours(), 'held');
  assert.equal(r.settings(), before, 'settings.json is only read while it holds');
  await old.stop();
  assert.equal(await w.ours(), 'unloaded', 'its window gone, the mode is followed once more');
  assert.deepEqual([w.turns.held, w.turns.freed], [null, 'gone']);
  for (let i = 0; i < 3; i++) assert.equal(await w.ours(), 'unloaded');
  assert.deepEqual(r.claude.calls().slice(4), [`plugin disable ${cw.REF}`], 'and then as before');
});

test('with no window to name, a window whose token mode is undone twice holds until the user changes the mode in it', async () => {
  const r = room(), shared = tmp();
  const w = pair(r, { unload: false, mode: 'all', shared });
  const steps = [];
  for (let i = 0; i < 6; i++) steps.push(await w.older(), await w.ours());
  assert.deepEqual(steps.slice(0, 8), ['unloaded', 'loaded', 'unloaded', 'loaded', 'unloaded', 'held', 'unloaded', 'held']);
  assert.deepEqual(r.claude.calls(), [`plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`, `plugin enable ${cw.REF}`, `plugin disable ${cw.REF}`]);
  assert.deepEqual([w.turns.held.unload, w.turns.held.by], [false, []]);
  assert.equal(cw.enabledIn(r.config, cw.REF), false);
  w.me.choice = choiceOf('new', 'essential', 5000);
  assert.equal(await w.ours(), 'loaded', 'the user\'s change in this window is followed');
  assert.deepEqual([w.turns.held, w.turns.freed], [null, 'changed']);
});

test('a window that holds follows again once Claude Code\'s settings are as its mode has them, and counts afresh', async (t) => {
  const r = room(), shared = tmp();
  const old = idle();
  t.after(old.stop);
  entryOf(shared, old.pid, 'old-project');
  const w = pair(r, { unload: true, mode: 'interface', shared });
  for (let i = 0; i < 3; i++) { await w.ours(); await w.older(); }
  assert.equal(await w.ours(), 'held');
  /* The user picks Interface features in the other window too. */
  assert.equal(await cw.follow({ unload: true, claude: r.claude.file, config: r.config }), 'unloaded');
  assert.equal(await w.ours(), 'unloaded');
  assert.deepEqual([w.turns.held, w.turns.freed, w.turns.undone], [null, 'settled', 0]);
  assert.equal(r.claude.calls().length, 5, 'nothing written for it');
});

test('a change made by a window that keeps the record never counts as undone: a window of this build defers to it instead', async () => {
  const r = room(), shared = tmp();
  const a = pair(r, { unload: true, mode: 'interface', at: 1000, shared });
  const bTurns = {};
  const b = () => cw.follow({ unload: false, choice: choiceOf('b', 'all', 2000), claude: r.claude.file, config: r.config, home: r.home, build: BUILD, turns: bTurns, shared });
  const steps = [];
  for (let i = 0; i < 10; i++) steps.push(await a.ours(), await b());
  assert.ok(!steps.includes('held'), steps.join(' '));
  assert.deepEqual(steps.slice(0, 4), ['unloaded', 'loaded', 'deferred', 'left']);
  assert.equal(a.turns.undone || 0, 0);
});

test('a settings.json the window\'s own change did not alter does not count as undone', async () => {
  const r = room(), shared = tmp();
  const w = pair(r, { unload: true, mode: 'interface', shared });
  /* A claude program that answers that it disabled the plugin and writes nothing. */
  const lazy = path.join(tmp(), process.platform === 'win32' ? 'claude.cmd' : 'claude');
  fs.writeFileSync(lazy, process.platform === 'win32' ? '@exit /b 0\r\n' : '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const go = () => cw.follow({ unload: true, choice: w.me.choice, claude: lazy, config: r.config, home: r.home, build: BUILD, turns: w.turns, shared });
  const steps = [];
  for (let i = 0; i < 4; i++) steps.push(await go());
  assert.deepEqual(steps, ['unloaded', 'unloaded', 'unloaded', 'unloaded']);
  assert.equal(w.turns.held || null, null);
});

test('each window of this build notes itself in the record, deferring or not, and only windows without a note are named', async (t) => {
  const r = room(), shared = tmp();
  const a = idle(), b = idle();
  t.after(a.stop);
  t.after(b.stop);
  await cw.follow({ unload: false, choice: choiceOf('one', 'all', 2000), claude: r.claude.file, config: r.config, home: r.home, build: BUILD });
  assert.equal(await cw.follow({ unload: true, choice: choiceOf('two', 'interface', 1000), claude: r.claude.file, config: r.config, home: r.home, build: BUILD }), 'deferred');
  const rec = cw.loadingRecord({ home: r.home });
  assert.deepEqual(Object.keys(rec.windows).sort(), ['one', 'two']);
  assert.deepEqual([rec.windows.one.pid, rec.windows.one.start, rec.windows.one.domain, rec.windows.two.window],
    [process.pid, startOf(process.pid) || '', ownDomain(), 'window two']);
  /* Two windows of other processes: one noted as a window of this build would be, one of a build that notes nothing. */
  const file = cw.loadingFile(r.home);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.windows.three = { pid: a.pid, start: startOf(a.pid) || '', domain: ownDomain(), window: 'noted', app: '', at: Date.now() };
  fs.writeFileSync(file, JSON.stringify(d));
  entryOf(shared, a.pid, 'noted');
  entryOf(shared, b.pid, 'not noted');
  entryOf(shared, process.pid, 'this one');
  assert.deepEqual(cw.unnoted({ home: r.home, shared }).map((x) => [x.pid, x.window]), [[b.pid, 'not noted']]);
  /* A note whose process has gone is dropped the next time the record is written. */
  await a.stop();
  await cw.follow({ unload: false, choice: choiceOf('four', 'all', 3000), claude: r.claude.file, config: r.config, home: r.home, build: BUILD });
  assert.deepEqual(Object.keys(cw.loadingRecord({ home: r.home }).windows).sort(), ['four', 'one', 'two']);
  assert.deepEqual(cw.unnoted({ home: r.home, shared }).map((x) => x.pid), [b.pid]);
});
