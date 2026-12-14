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

test('buildOf reads the version and VS Code\'s install stamp from the extension\'s manifest', () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '3.1.4', __metadata: { installedTimestamp: 1797225800604 } }));
  assert.deepEqual(cw.buildOf(root), { version: '3.1.4', installed: 1797225800604 });
  assert.deepEqual(cw.buildOf(tmp()), { version: '', installed: 0 });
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
