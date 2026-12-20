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

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-claude-wp-build-')));
const PY = { launcher: ['python3'], executable: '/usr/bin/python3' };
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };

/* A plugin as a build ships it, its hook script saying `text`. */
function plugin(text) {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: cw.MARKETPLACE }));
  fs.mkdirSync(path.join(dir, cw.PLUGIN, 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(dir, cw.PLUGIN, 'hooks', 'hooks.json'), JSON.stringify({ hooks: {} }));
  fs.writeFileSync(path.join(dir, cw.PLUGIN, 'hooks', 'say.py'), `print(${JSON.stringify(text)})\n`);
  return dir;
}
const said = (home) => fs.readFileSync(path.join(cw.marketDir(home), cw.PLUGIN, 'hooks', 'say.py'), 'utf8');

test('a window of an older build leaves the copy a newer build staged, and a newer build replaces an older one\'s', () => {
  const home = tmp(), oldOne = plugin('old'), newOne = plugin('new');
  const older = { version: '1.27.0', installed: 1000 }, newer = { version: '1.27.0', installed: 2000 };
  assert.deepEqual(cw.stage({ from: oldOne, home, python: PY, build: older }), { changed: true });
  assert.deepEqual(json(path.join(cw.marketDir(home), cw.STAGED_BY)), older);
  assert.deepEqual(cw.stage({ from: newOne, home, python: PY, build: newer }), { changed: true });
  assert.equal(said(home), 'print("new")\n');
  const left = cw.stage({ from: oldOne, home, python: PY, build: older });
  assert.deepEqual(left, { changed: false, newer });
  assert.equal(said(home), 'print("new")\n', 'the newer copy stays');
  assert.deepEqual(cw.stage({ from: newOne, home, python: PY, build: newer }), { changed: false }, 'the same copy is not staged again');
});

test('the same build, or a copy no build noted, is replaced as before', () => {
  const home = tmp(), a = plugin('a'), b = plugin('b');
  const same = { version: '1.27.0', installed: 5 };
  cw.stage({ from: a, home, python: PY, build: same });
  assert.equal(cw.stage({ from: b, home, python: PY, build: same }).changed, true);
  fs.unlinkSync(path.join(cw.marketDir(home), cw.STAGED_BY));
  assert.equal(cw.stage({ from: a, home, python: PY, build: { version: '1.0.0', installed: 0 } }).changed, true, 'an unnoted copy is anyone\'s');
  assert.equal(said(home), 'print("a")\n');
});

test('newerBuild: the later install when VS Code stamped both, else the higher version', () => {
  assert.equal(cw.newerBuild({ version: '1.26.0', installed: 9 }, { version: '1.27.0', installed: 3 }), true, 'installed again later wins, a lower version too');
  assert.equal(cw.newerBuild({ version: '1.28.0', installed: 0 }, { version: '1.27.5', installed: 7 }), true);
  assert.equal(cw.newerBuild({ version: '1.27.10' }, { version: '1.27.9' }), true);
  assert.equal(cw.newerBuild({ version: '1.27.0' }, { version: '1.27.0' }), false);
  assert.equal(cw.newerBuild(null, { version: '1.0.0' }), false);
  assert.equal(cw.compareVersions('2.0.0-beta.1', '2.0.0'), 0);
});

test('the note of the build that staged the copy is not part of its digest', () => {
  const home = tmp();
  cw.stage({ from: plugin('x'), home, python: PY, build: { version: '1.0.0', installed: 1 } });
  const d = cw.digest(cw.marketDir(home));
  fs.writeFileSync(path.join(cw.marketDir(home), cw.STAGED_BY), JSON.stringify({ version: '9.9.9', installed: 99 }));
  assert.equal(cw.digest(cw.marketDir(home)), d);
});

test('buildOf reads the version and VS Code\'s install stamp from the extension\'s manifest, and names the build by its files and its plugin\'s', () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '3.1.4', __metadata: { installedTimestamp: 1797225800604 } }));
  const b = cw.buildOf(root);
  assert.deepEqual([b.version, b.installed], ['3.1.4', 1797225800604]);
  assert.match(b.build, /^[0-9a-f]{12}$/, 'the hash the conversation host names a build by (src/agent-host/install.js buildOf)');
  assert.match(b.plugin, /^[0-9a-f]{16}$/);
  const none = cw.buildOf(tmp());
  assert.deepEqual([none.version, none.installed], ['', 0]);
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '3.1.4', __metadata: { installedTimestamp: 1797225900000 } }));
  assert.equal(cw.buildOf(root).build, b.build, 'installed again, it is the same build');
  fs.mkdirSync(path.join(root, 'chat', 'claude-plugin', cw.PLUGIN, 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(root, 'chat', 'claude-plugin', cw.PLUGIN, 'hooks', 'say.py'), 'print(1)\n');
  const other = cw.buildOf(root);
  assert.deepEqual([other.build, other.plugin !== b.plugin], [b.build, true], 'a build that changes only its plugin\'s scripts has a plugin of its own');
});

/* Builds of one version that VS Code did not stamp, as one run from its folder beside an installed one: neither is newer
   (newerBuild), and their hashes differ. */
const A = Object.freeze({ version: '1.27.0', installed: 0, build: 'aaaaaaaaaaaa', plugin: '1111111111111111' });
const B = Object.freeze({ version: '1.27.0', installed: 0, build: 'bbbbbbbbbbbb', plugin: '2222222222222222' });

test('of two builds neither of which is newer, neither replaces the copy the other staged, however often they take turns', () => {
  const home = tmp(), one = plugin('one'), two = plugin('two');
  assert.deepEqual([cw.newerBuild(A, B), cw.newerBuild(B, A)], [false, false]);
  assert.deepEqual(cw.stage({ from: one, home, python: PY, build: A }), { changed: true });
  const ino = fs.statSync(cw.marketDir(home)).ino;
  const turns = [];
  for (let i = 0; i < 20; i++) turns.push(i % 2 ? cw.stage({ from: one, home, python: PY, build: A }) : cw.stage({ from: two, home, python: PY, build: B }));
  assert.deepEqual(turns.filter((r) => r.changed), [], 'nothing is replaced');
  assert.deepEqual(turns[0], { changed: false, tie: A }, 'the answer says whose copy was left, and why: a build no older');
  assert.deepEqual(turns[1], { changed: false });
  assert.equal(said(home), 'print("one")\n');
  assert.equal(fs.statSync(cw.marketDir(home)).ino, ino, 'the folder in place is the first one');
  assert.deepEqual(json(path.join(cw.marketDir(home), cw.STAGED_BY)), A);
});

test('of two builds neither of which is newer, the one VS Code stamped and the one it did not leave each other\'s copy too', () => {
  const home = tmp();
  const stamped = { ...B, installed: 1797225800604 };
  assert.deepEqual([cw.newerBuild(A, stamped), cw.newerBuild(stamped, A)], [false, false]);
  cw.stage({ from: plugin('unstamped'), home, python: PY, build: A });
  assert.deepEqual(cw.stage({ from: plugin('stamped'), home, python: PY, build: stamped }), { changed: false, tie: A });
  assert.equal(said(home), 'print("unstamped")\n');
});

test('a copy a released build staged, which names no build hash, is left by a build no newer than it', () => {
  const home = tmp();
  const released = { version: '1.27.0', installed: 1797225800604 };
  cw.stage({ from: plugin('released'), home, python: PY, build: released });
  assert.deepEqual(cw.stage({ from: plugin('mine'), home, python: PY, build: A }), { changed: false, tie: released });
  assert.equal(said(home), 'print("released")\n');
  assert.equal(cw.stage({ from: plugin('mine'), home, python: PY, build: { ...A, installed: 1797225900000 } }).changed, true, 'a build installed after it replaces it');
});

test('the same build mends a copy whose files differ from its own, and a copy with no note of its build is replaced', () => {
  const home = tmp(), one = plugin('one');
  cw.stage({ from: one, home, python: PY, build: A });
  fs.writeFileSync(path.join(cw.marketDir(home), cw.PLUGIN, 'hooks', 'say.py'), 'broken\n');
  assert.deepEqual(cw.stage({ from: one, home, python: PY, build: { ...A } }), { changed: true });
  assert.equal(said(home), 'print("one")\n', 'mended');
  fs.unlinkSync(path.join(cw.marketDir(home), cw.STAGED_BY));
  assert.deepEqual(cw.stage({ from: plugin('two'), home, python: PY, build: B }), { changed: true });
  assert.deepEqual([said(home), json(path.join(cw.marketDir(home), cw.STAGED_BY))], ['print("two")\n', B]);
  fs.writeFileSync(path.join(cw.marketDir(home), cw.STAGED_BY), 'not a note');
  assert.equal(cw.stage({ from: one, home, python: PY, build: A }).changed, true, 'a note that does not read is no note');
});

test('register passes on that a newer build\'s copy was left staged', async () => {
  const home = tmp(), config = tmp();
  fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  const newer = { version: '1.27.0', installed: 2 };
  cw.stage({ from: plugin('new'), home, python: PY, build: newer });
  const r = await cw.register({ claude: '', config, home, python: PY, from: plugin('old'), build: { version: '1.27.0', installed: 1 } });
  assert.deepEqual([r.ok, r.changed, r.newer], [true, false, newer]);
});

test('a build run from its folder replaces the copy it staged there before its files changed, and only on that machine', () => {
  const home = tmp();
  const before = { ...A, root: path.join(home, 'work', 'agent-tower'), machine: 'machine-one' };
  const edited = { ...before, build: 'dddddddddddd', plugin: '4444444444444444' };
  cw.stage({ from: plugin('before'), home, python: PY, build: before });
  assert.deepEqual(cw.stage({ from: plugin('edited'), home, python: PY, build: edited }), { changed: true });
  assert.equal(said(home), 'print("edited")\n');
  const elsewhere = { ...edited, build: 'eeeeeeeeeeee', machine: 'machine-two' };
  assert.deepEqual(cw.stage({ from: plugin('elsewhere'), home, python: PY, build: elsewhere }), { changed: false, tie: edited },
    'the same path on another machine that shares the home folder is another folder');
  const b = cw.buildOf(home);
  assert.deepEqual([b.root, typeof b.machine, b.machine.length > 0], [path.resolve(home), 'string', true]);
});

test('register passes on that a build no older left its copy staged', async () => {
  const home = tmp(), config = tmp();
  fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [cw.REF]: [] } }));
  cw.stage({ from: plugin('a'), home, python: PY, build: A });
  const r = await cw.register({ claude: '', config, home, python: PY, from: plugin('b'), build: B });
  assert.deepEqual([r.ok, r.changed, r.tie, r.newer], [true, false, A, undefined]);
});

const ID_A = '34db0a2da164.20261220T031512345Z', ID_B = '34db0a2da164+.20261220T041512345Z';

test('buildOf names the package\'s build id from build-id.json beside package.json, and none for a copy without one', () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '3.1.4' }));
  assert.equal(cw.buildOf(root).id, '', 'a copy run from its source folder has no build id');
  fs.writeFileSync(path.join(root, 'build-id.json'), JSON.stringify({ id: ID_A, commit: '34db0a2da1640000000000000000000000000000', dirty: false, packed: '2026-12-20T03:15:12.345Z' }));
  assert.equal(cw.buildOf(root).id, ID_A);
  fs.writeFileSync(path.join(root, 'build-id.json'), JSON.stringify({ id: 'not an id' }));
  assert.equal(cw.buildOf(root).id, '', 'a record whose id is not of the shape build/pack-stage.js writes is none');
});

test('the note of the build that staged the copy keeps its build id', () => {
  const home = tmp();
  const b = { version: '1.6.0', installed: 0, id: ID_A, build: 'abcdef123456' };
  cw.stage({ from: plugin('x'), home, python: PY, build: b });
  assert.deepEqual(json(path.join(cw.marketDir(home), cw.STAGED_BY)), b);
});

test('stampText names a note\'s build id, with the host copy\'s hash after it; a note with no build id reads as before', () => {
  assert.equal(cw.stampText({ version: '1.6.0', installed: 1797225800604, id: ID_A, build: 'abcdef123456' }),
    `1.6.0, installed 2026-12-14T05:23:20.604Z, build ${ID_A}, host copy abcdef123456`);
  assert.equal(cw.stampText({ version: '1.6.0', installed: 0, id: ID_A }), `1.6.0, not installed by VS Code, build ${ID_A}`);
  assert.equal(cw.stampText({ version: '1.5.0', installed: 1797225800604, build: 'abcdef123456' }), '1.5.0, installed 2026-12-14T05:23:20.604Z, build abcdef123456');
  assert.equal(cw.stampText({ version: '1.5.0', installed: 0 }), '1.5.0, not installed by VS Code');
  assert.equal(cw.stampText(null), 'no version, not installed by VS Code');
});

test('the build id plays no part in which build is newer: two packages of one version leave each other\'s copy, and versions still decide', () => {
  const home = tmp(), a = plugin('a'), b = plugin('b');
  const A = { version: '1.6.0', installed: 0, id: ID_A, build: 'aaaaaaaaaaaa' }, B = { version: '1.6.0', installed: 0, id: ID_B, build: 'bbbbbbbbbbbb' };
  assert.equal(cw.stage({ from: a, home, python: PY, build: A }).changed, true);
  assert.deepEqual(cw.stage({ from: b, home, python: PY, build: B }), { changed: false, tie: A }, 'of one version, neither is newer whatever their ids');
  assert.equal(said(home), 'print("a")\n');
  const old = { version: '1.7.0', installed: 0, build: 'cccccccccccc' };
  fs.writeFileSync(path.join(cw.marketDir(home), cw.STAGED_BY), JSON.stringify(old));
  assert.deepEqual(cw.stage({ from: b, home, python: PY, build: B }), { changed: false, newer: old }, 'a note with no build id of a higher version is newer');
  assert.equal(cw.stage({ from: b, home, python: PY, build: { ...B, version: '1.8.0' } }).changed, true, 'and one of a lower version is older');
});
