// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* lib/own-build.js, with which the conversation host step (lib/agent-host.js) gives its third window a build of its own. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ownBuild, installedIn, FILE } = require('./lib/own-build');

const ROOT = path.join(__dirname, '..', '..', '..');
const { buildOf, filesOf } = require(path.join(ROOT, 'src', 'agent-host', 'install.js'));
const { buildOrder } = require(path.join(ROOT, 'src', 'build-order.js'));
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const ID = `${PKG.publisher}.${PKG.name}`.toLowerCase();

/* Agent Tower as VS Code installs it into the extensions folder `exts`, stamped `stamp`: its folder, with package.json
   and the file own-build.js changes, beside the extensions.json VS Code keeps there. */
function install(exts, stamp) {
  const dir = path.join(exts, `${ID}-${PKG.version}`);
  fs.mkdirSync(path.join(dir, ...path.dirname(FILE).split('/')), { recursive: true });
  const { __metadata, ...pkg } = PKG;
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ ...pkg, __metadata: { installedTimestamp: stamp, source: 'vsix' } }, null, '\t'));
  fs.copyFileSync(path.join(ROOT, ...FILE.split('/')), path.join(dir, ...FILE.split('/')));
  fs.writeFileSync(path.join(exts, 'extensions.json'), '[]');
  return dir;
}

test('the file it changes is one the conversation host copies, so the build is named after it', () => {
  assert.ok(filesOf(ROOT).includes(FILE), `${FILE} is in install.js COPIED`);
});

test('one package installed into two folders is one build, until one of them is given a build of its own', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'own-build-test-'));
  try {
    const first = install(path.join(tmp, 'exts'), 1000);
    const third = install(path.join(tmp, 'exts-3'), 2000);
    assert.equal(buildOf(third), buildOf(first), 'installed later, the same package is the same build');
    assert.equal(installedIn(path.join(tmp, 'exts-3')), third);
    assert.equal(ownBuild(path.join(tmp, 'exts-3'), "window 3's build */ of its own"), third);
    assert.notEqual(buildOf(third), buildOf(first), 'with the comment added it is a build of its own');
    assert.equal(buildOrder(third).installed, 2000, 'still stamped as installed when it was');
    assert.equal(buildOf(first), buildOf(install(path.join(tmp, 'exts-2'), 1500)), 'and the folder it did not change is as it was');
    const text = fs.readFileSync(path.join(third, ...FILE.split('/')), 'utf8');
    assert.ok(text.endsWith("\n/* window 3's build * / of its own */\n"), 'the mark is one comment, closed once');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('it refuses a folder that does not hold exactly one Agent Tower', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'own-build-test-'));
  try {
    fs.mkdirSync(path.join(tmp, 'empty'));
    assert.throws(() => ownBuild(path.join(tmp, 'empty'), 'x'), /found 0/);
    install(path.join(tmp, 'two'), 1);
    const other = path.join(tmp, 'two', `${ID}-0.1.0`);
    fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, 'package.json'), '{}');
    fs.mkdirSync(path.join(tmp, 'two', `${ID}-plus-1.0.0`));
    fs.writeFileSync(path.join(tmp, 'two', `${ID}-plus-1.0.0`, 'package.json'), '{}');
    assert.throws(() => ownBuild(path.join(tmp, 'two'), 'x'), /found 2/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
